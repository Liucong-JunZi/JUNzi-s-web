import { useCallback, useEffect, useState } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { authAPI } from '../api';
import { useAuthStore } from '../store/authStore';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

// Custom Github icon
function GithubIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/>
    </svg>
  );
}

export function Login() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { setUser, isAuthenticated } = useAuthStore();
  const [isProcessing, setIsProcessing] = useState(false);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const oauthError = searchParams.get('oauth_error');

  // Handle session restoration from OAuth callback
  const handleCallback = useCallback(async () => {
    setIsProcessing(true);
    try {
      const user = await authAPI.me();
      setUser(user);
      // Redirect to the original page after login, or home
      const redirectPath = authAPI.getRedirectPath() || '/';
      navigate(redirectPath);
    } catch (error) {
      console.error('Login failed:', error);
      navigate('/login');
    } finally {
      setIsProcessing(false);
    }
  }, [navigate, setUser]);

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/');
      return;
    }

    // Check if this is an OAuth callback (no code parameter with cookie-based auth)
    const fromCallback = searchParams.get('callback');
    if (fromCallback === 'true' && !isProcessing) {
      handleCallback();
    }
  }, [handleCallback, searchParams, isAuthenticated, isProcessing, navigate]);

  const saveRedirectTarget = () => {
    const from = (location.state as { from?: { pathname?: string } })?.from?.pathname;
    const existing = sessionStorage.getItem('redirectAfterLogin');
    if (from && from !== '/login') {
      sessionStorage.setItem('redirectAfterLogin', from);
    } else if (!existing || existing === '/login') {
      sessionStorage.removeItem('redirectAfterLogin');
    }
  };

  const handleGitHubLogin = () => {
    saveRedirectTarget();
    authAPI.login();
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (mode === 'register' && password !== confirmPassword) {
      setFormError(t('login.passwordMismatch'));
      return;
    }

    setSubmitting(true);
    saveRedirectTarget();
    try {
      const user = mode === 'register'
        ? await authAPI.register(username.trim(), password)
        : await authAPI.loginWithPassword(username.trim(), password);
      setUser(user);
      const redirectPath = authAPI.getRedirectPath() || '/';
      navigate(redirectPath);
    } catch (error: unknown) {
      const msg = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setFormError(msg || t('login.credentialsFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  if (isAuthenticated) {
    return null;
  }

  if (oauthError) {
    return (
      <div className="container mx-auto px-4 py-12">
        <div className="max-w-md mx-auto text-center">
          <p className="text-destructive">{t('login.oauthFailed')}</p>
          <Button className="mt-4" onClick={() => navigate('/login')}>
            {t('login.tryAgain')}
          </Button>
        </div>
      </div>
    );
  }

  const fromCallback = searchParams.get('callback');
  if (fromCallback) {
    return (
      <div className="container mx-auto px-4 py-12">
        <div className="max-w-md mx-auto text-center">
          <p>{t('login.loggingIn')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-12">
      <div className="max-w-md mx-auto">
        <Card>
          <CardHeader className="text-center">
            <CardTitle className="text-2xl">
              {mode === 'login' ? t('login.title') : t('login.registerTitle')}
            </CardTitle>
            <CardDescription>
              {t('login.description')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-md bg-muted p-1">
              <Button
                type="button"
                variant={mode === 'login' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => {
                  setMode('login');
                  setFormError('');
                }}
              >
                {t('login.tabLogin')}
              </Button>
              <Button
                type="button"
                variant={mode === 'register' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => {
                  setMode('register');
                  setFormError('');
                }}
              >
                {t('login.tabRegister')}
              </Button>
            </div>

            <form onSubmit={handlePasswordSubmit} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="login-username">{t('login.username')}</Label>
                <Input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  placeholder={t('login.usernamePlaceholder')}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  minLength={2}
                  maxLength={32}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="login-password">{t('login.password')}</Label>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder={t('login.passwordPlaceholder')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                />
              </div>

              {mode === 'register' && (
                <div className="space-y-1.5">
                  <Label htmlFor="login-confirm-password">{t('login.confirmPassword')}</Label>
                  <Input
                    id="login-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder={t('login.confirmPasswordPlaceholder')}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={6}
                  />
                </div>
              )}

              {formError && (
                <p className="text-sm text-destructive" role="alert">{formError}</p>
              )}

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting
                  ? t('login.loggingIn')
                  : mode === 'login'
                    ? t('login.tabLogin')
                    : t('login.registerSubmit')}
              </Button>
            </form>

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">{t('login.or')}</span>
              </div>
            </div>

            <Button onClick={handleGitHubLogin} variant="outline" className="w-full" size="lg" data-testid="github-login-btn">
              <GithubIcon className="mr-2 h-5 w-5" />
              {t('login.continueWithGithub')}
            </Button>

            <div className="text-center text-sm text-muted-foreground">
              <p>
                {t('login.termsText')}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
