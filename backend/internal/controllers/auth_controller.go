package controllers

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/liucong/personal-website/internal/audit"
	"github.com/liucong/personal-website/internal/cache"
	"github.com/liucong/personal-website/internal/config"
	"github.com/liucong/personal-website/internal/database"
	"github.com/liucong/personal-website/internal/models"
	"github.com/redis/go-redis/v9"
	"golang.org/x/crypto/bcrypt"
	"golang.org/x/oauth2"
	"golang.org/x/oauth2/github"
	"gorm.io/gorm"
)

type AuthController struct {
	cfg         *config.Config
	oauthConf   *oauth2.Config
	frontendURL string
}

func NewAuthController(cfg *config.Config) *AuthController {
	return &AuthController{
		cfg: cfg,
		oauthConf: &oauth2.Config{
			ClientID:     cfg.GitHub.ClientID,
			ClientSecret: cfg.GitHub.ClientSecret,
			Scopes:       []string{"user:email"},
			Endpoint:     github.Endpoint,
			RedirectURL:  cfg.GitHub.CallbackURL,
		},
		frontendURL: func() string {
			if v := os.Getenv("FRONTEND_URL"); v != "" {
				return v
			}
			return "http://localhost:5173"
		}(),
	}
}

type GitHubUser struct {
	ID        int    `json:"id"`
	Login     string `json:"login"`
	Email     string `json:"email"`
	AvatarURL string `json:"avatar_url"`
	Bio       string `json:"bio"`
}

// isSecureCookie determines whether auth cookies should carry the Secure flag.
// COOKIE_SECURE takes precedence when explicitly set. Otherwise the frontend
// URL scheme is used so plain-HTTP deployments do not silently lose cookies.
// If the URL is missing or unrecognised, production mode remains fail-closed.
func isSecureCookie() bool {
	if value := strings.ToLower(strings.TrimSpace(os.Getenv("COOKIE_SECURE"))); value != "" {
		switch value {
		case "true", "1", "yes", "on":
			return true
		case "false", "0", "no", "off":
			return false
		default:
			log.Printf("[WARN] COOKIE_SECURE=%q is invalid; falling back to FRONTEND_URL", value)
		}
	}

	frontendURL := strings.ToLower(strings.TrimSpace(os.Getenv("FRONTEND_URL")))
	switch {
	case strings.HasPrefix(frontendURL, "https://"):
		return true
	case strings.HasPrefix(frontendURL, "http://"):
		return false
	default:
		return os.Getenv("APP_ENV") == "production" || os.Getenv("GIN_MODE") == "release"
	}
}

// setCookie sets a cookie with SameSite=Lax using http.SetCookie.
func setCookie(c *gin.Context, name, value string, maxAge int, httpOnly bool) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name:     name,
		Value:    value,
		MaxAge:   maxAge,
		Path:     "/",
		Secure:   isSecureCookie(),
		HttpOnly: httpOnly,
		SameSite: http.SameSiteLaxMode,
	})
}

// githubOAuthHTTPClient supports an optional outbound proxy. Direct requests
// must resolve their original hostname: GitHub API IPs do not necessarily serve
// github.com OAuth endpoints, even when the TLS handshake succeeds.
func githubOAuthHTTPClient(proxyURL string) *http.Client {
	baseTransport, ok := http.DefaultTransport.(*http.Transport)
	if !ok {
		return &http.Client{Timeout: 20 * time.Second}
	}

	transport := baseTransport.Clone()
	dialer := &net.Dialer{Timeout: 10 * time.Second}
	if proxyURL != "" {
		parsedProxy, err := url.Parse(proxyURL)
		if err == nil {
			transport.Proxy = http.ProxyURL(parsedProxy)
			transport.DialContext = dialer.DialContext
			return &http.Client{Transport: transport, Timeout: 20 * time.Second}
		}
	}

	transport.DialContext = dialer.DialContext

	return &http.Client{Transport: transport, Timeout: 20 * time.Second}
}

func (ac *AuthController) redirectOAuthError(c *gin.Context) {
	frontendURL := strings.TrimRight(ac.frontendURL, "/")
	c.Redirect(http.StatusSeeOther, frontendURL+"/login?oauth_error=oauth_failed")
}

// generateCSRFToken generates a random CSRF token encoded as base64.
func generateCSRFToken() (string, error) {
	bytes := make([]byte, 32)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(bytes), nil
}

// generateState generates a random state string for CSRF protection
func (ac *AuthController) generateState() (string, error) {
	bytes := make([]byte, 32)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	return hex.EncodeToString(bytes), nil
}

// tokenHash returns a SHA-256 hex digest of the token string for use as a
// Redis blocklist key. Using a hash avoids storing raw tokens in Redis.
func tokenHash(tokenString string) string {
	h := sha256.Sum256([]byte(tokenString))
	return hex.EncodeToString(h[:])
}

// revokeRefreshToken adds a refresh token to the Redis blocklist.
// The TTL is set to the token's remaining lifetime so the entry auto-expires.
func revokeRefreshToken(tokenString string, expiresAt time.Time) error {
	key := "refresh_revoked:" + tokenHash(tokenString)
	ttl := time.Until(expiresAt)
	if ttl <= 0 {
		return nil // already expired, no need to blocklist
	}
	ctx := context.Background()
	return cache.Client.Set(ctx, key, "1", ttl).Err()
}

// isRefreshTokenRevoked checks whether a refresh token has been revoked.
// redis.Nil (key not found) means the token is NOT revoked — this is the normal case.
// Redis connection errors are treated as fail-open (not revoked) for availability.
// JWT signature validation still provides authentication security even when
// the revocation check is bypassed by a Redis outage.
func isRefreshTokenRevoked(tokenString string) bool {
	key := "refresh_revoked:" + tokenHash(tokenString)
	ctx := context.Background()
	_, err := cache.Client.Get(ctx, key).Result()
	if err == redis.Nil {
		return false // key not found → token is NOT revoked (normal case)
	}
	if err != nil {
		// Redis unavailable → fail-open for availability.
		// Log the error so operators can investigate repeated Redis failures.
		log.Printf("[WARN] Redis error during token revocation check: %v", err)
		return false
	}
	return true // key exists → token IS revoked
}

// GitHubRedirect redirects to GitHub OAuth page
func (ac *AuthController) GitHubRedirect(c *gin.Context) {
	// Generate random state for CSRF protection
	state, err := ac.generateState()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate state"})
		return
	}

	// Store state in Redis with 10 minute expiration
	ctx := context.Background()
	if err := cache.Client.Set(ctx, "oauth_state:"+state, "1", 10*time.Minute).Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to store state"})
		return
	}

	setCookie(c, "oauth_state", state, 600, true)

	url := ac.oauthConf.AuthCodeURL(state, oauth2.AccessTypeOffline)
	c.Redirect(http.StatusTemporaryRedirect, url)
}

// GitHubCallback handles GitHub OAuth callback
func (ac *AuthController) GitHubCallback(c *gin.Context) {
	fail := func(reason string) {
		log.Printf("[WARN] GitHub OAuth callback failed: %s", reason)
		ac.redirectOAuthError(c)
	}

	code := c.Query("code")
	if code == "" {
		fail("code not provided")
		return
	}

	// Validate state for CSRF protection
	state := c.Query("state")
	if state == "" {
		fail("state not provided")
		return
	}

	cookieState, err := c.Cookie("oauth_state")
	if err != nil || cookieState != state {
		fail("invalid state cookie")
		return
	}
	setCookie(c, "oauth_state", "", -1, true)

	ctx := context.Background()
	stateKey := "oauth_state:" + state
	if err := cache.Client.Get(ctx, stateKey).Err(); err != nil {
		fail("invalid or expired state")
		return
	}
	// Delete used state
	cache.Client.Del(ctx, stateKey)

	// Use the same outbound route for token exchange and the subsequent GitHub
	// user API request. The server can set GITHUB_OAUTH_PROXY to a trusted
	// HTTP CONNECT proxy when direct GitHub access is blocked.
	oauthHTTPClient := githubOAuthHTTPClient(ac.cfg.GitHub.ProxyURL)
	oauthCtx, cancelOAuth := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancelOAuth()
	oauthCtx = context.WithValue(oauthCtx, oauth2.HTTPClient, oauthHTTPClient)
	token, err := ac.oauthConf.Exchange(oauthCtx, code)
	if err != nil {
		audit.Log("login_failed", "OAuth token exchange failed", c)
		log.Printf("[WARN] GitHub OAuth token exchange failed: %v", err)
		fail("token exchange")
		return
	}

	// Get user info from GitHub
	userCtx, cancelUser := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancelUser()
	userCtx = context.WithValue(userCtx, oauth2.HTTPClient, oauthHTTPClient)
	client := ac.oauthConf.Client(userCtx, token)
	resp, err := client.Get("https://api.github.com/user")
	if err != nil {
		fail("failed to get user info")
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		fail("GitHub user info request failed")
		return
	}

	var ghUser GitHubUser
	if err := json.NewDecoder(resp.Body).Decode(&ghUser); err != nil {
		fail("failed to parse user info")
		return
	}

	// Validate required fields from GitHub response
	if ghUser.ID == 0 || ghUser.Login == "" {
		fail("invalid GitHub user info")
		return
	}

	// Check if user exists
	ghID := fmt.Sprintf("%d", ghUser.ID)
	var user models.User
	result := database.DB.Where("github_id = ?", ghID).First(&user)

	if result.Error == gorm.ErrRecordNotFound {
		// Create new user
		user = models.User{
			GitHubID:  &ghID,
			Username:  ghUser.Login,
			Email:     ghUser.Email,
			AvatarURL: ghUser.AvatarURL,
			Bio:       ghUser.Bio,
			Role:      "user",
		}
		if err := database.DB.Create(&user).Error; err != nil {
			fail("failed to create user")
			return
		}
	} else if result.Error != nil {
		fail("database error")
		return
	}

	if _, err := ac.issueAuthCookies(c, &user); err != nil {
		fail("failed to generate auth tokens")
		return
	}

	audit.Log("login_success", fmt.Sprintf("user_id=%d github_login=%s", user.ID, ghUser.Login), c)

	// Redirect to frontend
	frontendURL := strings.TrimRight(ac.frontendURL, "/")
	c.Redirect(http.StatusSeeOther, frontendURL+"/auth/callback")
}

func publicUserResponse(user *models.User) gin.H {
	return gin.H{
		"id":         user.ID,
		"username":   user.Username,
		"email":      user.Email,
		"avatar_url": user.AvatarURL,
		"bio":        user.Bio,
		"role":       user.Role,
		"created_at": user.CreatedAt,
		"updated_at": user.UpdatedAt,
	}
}

func (ac *AuthController) issueAuthCookies(c *gin.Context, user *models.User) (string, error) {
	now := time.Now()

	// Access token (1 hour)
	accessToken := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub":  user.ID,
		"role": user.Role,
		"type": "access",
		"exp":  now.Add(time.Hour).Unix(),
		"iat":  now.Unix(),
	})
	accessTokenString, err := accessToken.SignedString([]byte(ac.cfg.JWT.Secret))
	if err != nil {
		return "", err
	}

	// Refresh token (7 days) with unique ID for revocation
	refreshToken := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub":  user.ID,
		"type": "refresh",
		"jti":  uuid.New().String(),
		"exp":  now.Add(time.Hour * 24 * 7).Unix(),
		"iat":  now.Unix(),
	})
	refreshTokenString, err := refreshToken.SignedString([]byte(ac.cfg.JWT.Secret))
	if err != nil {
		return "", err
	}

	csrfToken, err := generateCSRFToken()
	if err != nil {
		return "", err
	}

	setCookie(c, "access_token", accessTokenString, 3600, true)
	setCookie(c, "refresh_token", refreshTokenString, 604800, true)
	setCookie(c, "csrf_token", csrfToken, 3600, false)
	return csrfToken, nil
}

type CredentialsRequest struct {
	Username string `json:"username" binding:"required"`
	Password string `json:"password" binding:"required"`
}

func validateCredentials(username, password string) (string, string) {
	u := strings.TrimSpace(username)
	runeCount := len([]rune(u))
	if runeCount < 2 || runeCount > 32 {
		return "", "Username must be 2–32 characters"
	}
	if strings.ContainsAny(u, " \t\r\n") {
		return "", "Username cannot contain whitespace"
	}
	if len(password) < 6 {
		return "", "Password must be at least 6 characters"
	}
	if len(password) > 72 {
		return "", "Password must be at most 72 bytes"
	}
	return u, ""
}

// Register creates a local username+password user with minimal fields and logs them in.
func (ac *AuthController) Register(c *gin.Context) {
	var req CredentialsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Username and password are required"})
		return
	}

	username, validationErr := validateCredentials(req.Username, req.Password)
	if validationErr != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": validationErr})
		return
	}

	var existing models.User
	err := database.DB.Where("LOWER(username) = ? OR LOWER(email) = ?", strings.ToLower(username), strings.ToLower(username)).First(&existing).Error
	if err == nil {
		c.JSON(http.StatusConflict, gin.H{"error": "Username is already taken"})
		return
	}
	if err != gorm.ErrRecordNotFound {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Database error"})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to hash password"})
		return
	}

	user := models.User{
		Username:     username,
		PasswordHash: string(hash),
		Role:         "user",
	}
	if err := database.DB.Create(&user).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create user"})
		return
	}

	csrfToken, err := ac.issueAuthCookies(c, &user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate auth tokens"})
		return
	}

	audit.Log("register_success", fmt.Sprintf("user_id=%d username=%s", user.ID, user.Username), c)
	c.JSON(http.StatusCreated, gin.H{"user": publicUserResponse(&user), "csrf_token": csrfToken})
}

// Login authenticates a local username+password user.
func (ac *AuthController) Login(c *gin.Context) {
	var req CredentialsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Username and password are required"})
		return
	}

	username := strings.TrimSpace(req.Username)
	lower := strings.ToLower(username)
	var user models.User
	if err := database.DB.Where("(LOWER(username) = ? OR LOWER(email) = ?) AND password_hash IS NOT NULL AND password_hash <> ''", lower, lower).First(&user).Error; err != nil {
		audit.Log("login_failed", fmt.Sprintf("password login failed username=%s", username), c)
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid username or password"})
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		audit.Log("login_failed", fmt.Sprintf("password login mismatch user_id=%d", user.ID), c)
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid username or password"})
		return
	}

	csrfToken, err := ac.issueAuthCookies(c, &user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate auth tokens"})
		return
	}

	audit.Log("login_success", fmt.Sprintf("user_id=%d username=%s method=password", user.ID, user.Username), c)
	c.JSON(http.StatusOK, gin.H{"user": publicUserResponse(&user), "csrf_token": csrfToken})
}

// GetCurrentUser returns current user info
func (ac *AuthController) GetCurrentUser(c *gin.Context) {
	userID, exists := c.Get("userID")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}

	var user models.User
	if err := database.DB.First(&user, userID).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "User not found"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"user": gin.H{
		"id":         user.ID,
		"username":   user.Username,
		"email":      user.Email,
		"avatar_url": user.AvatarURL,
		"bio":        user.Bio,
		"role":       user.Role,
		"created_at": user.CreatedAt,
		"updated_at": user.UpdatedAt,
	}})
}

// RefreshToken refreshes the access token using a valid refresh token.
// The old refresh token is blocklisted in Redis to prevent reuse (rotation).
func (ac *AuthController) RefreshToken(c *gin.Context) {
	refreshTokenStr, err := c.Cookie("refresh_token")
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Refresh token not found"})
		return
	}

	// Check if the token has been revoked (fail-closed)
	if isRefreshTokenRevoked(refreshTokenStr) {
		audit.Log("token_revoked_used", "revoked refresh token presented", c)
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Refresh token has been revoked"})
		return
	}

	token, err := jwt.Parse(refreshTokenStr, func(token *jwt.Token) (interface{}, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
		}
		return []byte(ac.cfg.JWT.Secret), nil
	})

	if err != nil || !token.Valid {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid refresh token"})
		return
	}

	claims, ok := token.Claims.(jwt.MapClaims)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid token claims"})
		return
	}

	// Verify it's a refresh token
	tokenType, ok := claims["type"].(string)
	if !ok || tokenType != "refresh" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid token type"})
		return
	}

	userID := claims["sub"]

	// Verify user still exists
	var user models.User
	if err := database.DB.First(&user, userID).Error; err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not found"})
		return
	}

	// Revoke the old refresh token now that we've validated it
	// (rotation: each refresh token can only be used once)
	if exp, ok := claims["exp"].(float64); ok {
		revokeRefreshToken(refreshTokenStr, time.Unix(int64(exp), 0))
	}

	now := time.Now()

	// Generate new access token (1 hour expiration)
	accessToken := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub":  user.ID,
		"role": user.Role,
		"type": "access",
		"exp":  now.Add(time.Hour).Unix(),
		"iat":  now.Unix(),
	})

	accessTokenString, err := accessToken.SignedString([]byte(ac.cfg.JWT.Secret))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate access token"})
		return
	}

	// Generate new refresh token with rotation
	newRefreshJTI := uuid.New().String()
	newRefreshToken := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub":  user.ID,
		"type": "refresh",
		"jti":  newRefreshJTI,
		"exp":  now.Add(time.Hour * 24 * 7).Unix(),
		"iat":  now.Unix(),
	})

	newRefreshTokenString, err := newRefreshToken.SignedString([]byte(ac.cfg.JWT.Secret))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate refresh token"})
		return
	}

	// Set new token cookies
	setCookie(c, "access_token", accessTokenString, 3600, true)
	setCookie(c, "refresh_token", newRefreshTokenString, 604800, true)

	// Generate new CSRF token
	csrfToken, err := generateCSRFToken()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate CSRF token"})
		return
	}
	setCookie(c, "csrf_token", csrfToken, 3600, false)

	c.JSON(http.StatusOK, gin.H{"message": "Token refreshed successfully", "csrf_token": csrfToken})
}

// Logout handles user logout — revokes the refresh token and clears cookies.
func (ac *AuthController) Logout(c *gin.Context) {
	// Revoke the refresh token if present
	if refreshTokenStr, err := c.Cookie("refresh_token"); err == nil && refreshTokenStr != "" {
		// Parse to get expiry for blocklist TTL
		if token, err := jwt.Parse(refreshTokenStr, func(token *jwt.Token) (interface{}, error) {
			if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
			}
			return []byte(ac.cfg.JWT.Secret), nil
		}); err == nil && token.Valid {
			if claims, ok := token.Claims.(jwt.MapClaims); ok {
				if exp, ok := claims["exp"].(float64); ok {
					revokeRefreshToken(refreshTokenStr, time.Unix(int64(exp), 0))
				}
			}
		}
	}

	// Clear cookies by setting max age to -1
	setCookie(c, "access_token", "", -1, true)
	setCookie(c, "refresh_token", "", -1, true)
	setCookie(c, "csrf_token", "", -1, false)
	audit.Log("logout", "user logged out", c)
	c.JSON(http.StatusOK, gin.H{"message": "Logged out successfully"})
}
