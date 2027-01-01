import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { MotionLink as Link } from '../components/MotionLink';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { postsAPI, commentsAPI } from '../api';
import type { Post, Comment as CommentType } from '../types';
import { ssrValue } from '../ssr/data';
import { CoverImage } from '../components/CoverImage';
import { PostAuthor } from '../components/PostAuthor';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Textarea } from '../components/ui/textarea';
import { Calendar, Clock, Heart, MessageCircle, ArrowLeft } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useToast } from '../hooks/use-toast';
import { usePageMeta } from '../hooks/usePageMeta';
import { formatDay } from '../lib/date';
import { Markdown } from '../components/Markdown';

export function BlogPost() {
  const { t } = useTranslation();
  const { slug } = useParams<{ slug: string }>();
  const candidate = ssrValue('post') as Post | undefined;
  const seededPost = candidate?.slug === slug ? candidate : undefined;
  const [post, setPost] = useState<Post | null>(() => seededPost ?? null);
  const [comments, setComments] = useState<CommentType[]>([]);
  const [loading, setLoading] = useState(() => !seededPost && !ssrValue('notFound'));
  const [commentText, setCommentText] = useState('');
  const [commentPage, setCommentPage] = useState(1);
  const [commentTotal, setCommentTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [liked, setLiked] = useState(false);
  const { isAuthenticated } = useAuthStore();
  const { toast } = useToast();
  usePageMeta({
    title: post?.title ?? 'Blog',
    description: post?.summary || undefined,
    canonical: post ? `https://junziliucong.online/blog/${post.slug}` : undefined,
    type: 'article',
  });

  const fetchPost = useCallback(async () => {
    if (!seededPost) setLoading(true);
    try {
      const data = await postsAPI.getBySlug(slug!);
      setPost(data);
      setLiked(data.liked || false);
    } catch (error) {
      setPost(null);
      console.error('Failed to fetch post:', error);
    } finally {
      setLoading(false);
    }
  }, [slug, seededPost]);

  const fetchComments = useCallback(async (page = 1) => {
    if (page === 1) {
      try {
        const data = await commentsAPI.getByPostSlug(slug!, { page: 1, page_size: 10 });
        setComments(data.comments);
        setCommentTotal(data.total);
        setCommentPage(1);
      } catch (error) {
        console.error('Failed to fetch comments:', error);
      }
    } else {
      setLoadingMore(true);
      try {
        const data = await commentsAPI.getByPostSlug(slug!, { page, page_size: 10 });
        setComments((prev) => [...prev, ...data.comments]);
        setCommentTotal(data.total);
        setCommentPage(page);
      } catch (error) {
        console.error('Failed to fetch comments:', error);
      } finally {
        setLoadingMore(false);
      }
    }
  }, [slug]);

  useEffect(() => {
    if (slug) {
      fetchPost();
      fetchComments(1);
    }
  }, [fetchComments, fetchPost, slug]);

  const handleLike = async () => {
    if (!post) return;
    if (!isAuthenticated) {
      toast({
        title: t('common.loginRequired') || 'Login Required',
        description: t('blogPost.loginToComment'),
        variant: 'destructive',
      });
      return;
    }
    // Optimistic update
    const wasLiked = liked;
    const prevCount = post.like_count;
    setLiked(!wasLiked);
    setPost({ ...post, like_count: wasLiked ? prevCount - 1 : prevCount + 1 });

    try {
      const result = await postsAPI.like(post.id);
      setLiked(result.liked);
      setPost({ ...post, like_count: result.like_count });
      toast({
        title: result.liked ? t('blogPost.liked') + '!' : 'Unliked',
        description: result.liked ? t('blogPost.liked') + '!' : 'You unliked this post',
      });
    } catch {
      // Revert optimistic update
      setLiked(wasLiked);
      setPost({ ...post, like_count: prevCount });
      toast({
        title: t('common.error') || 'Error',
        description: 'Failed to update like',
        variant: 'destructive',
      });
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post || !commentText.trim()) return;

    try {
      await commentsAPI.create({ content: commentText, postId: post.id });
      setCommentText('');
      fetchComments();
      toast({
        title: t('blogPost.commentSubmitted'),
        description: t('blogPost.commentPublished'),
      });
    } catch {
      toast({
        title: t('common.error') || 'Error',
        description: 'Failed to add comment',
        variant: 'destructive',
      });
    }
  };

  const formatDate = (dateString: string) => formatDay(dateString);

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-12">
        <div className="text-center">{t('common.loading')}</div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="container mx-auto px-4 py-12">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-4">{t('blogPost.postNotFound')}</h1>
          <Button asChild>
            <Link to="/blog">
              <ArrowLeft className="mr-2 h-4 w-4" />
              {t('blogPost.backToBlog')}
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-12">
      {/* Back Button */}
      <Button variant="ghost" asChild className="mb-6">
        <Link to="/blog">
          <ArrowLeft className="mr-2 h-4 w-4" />
          {t('blogPost.backToBlog')}
        </Link>
      </Button>

      {/* Post Header */}
      <article className="max-w-4xl mx-auto mb-12">
        <header className="mb-8">
          <h1 className="display-title text-4xl mb-4" data-testid="post-title">{post.title}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted-foreground mb-4">
            <PostAuthor username={post.author?.username} />
            <div className="flex items-center gap-1">
              <Calendar className="h-4 w-4" />
              <span>{formatDate(post.created_at)}</span>
            </div>
            <div className="flex items-center gap-1">
              <Clock className="h-4 w-4" />
              <span>{t('blogPost.minRead', { count: Math.ceil(post.content.length / 200) })}</span>
            </div>
            <div className="flex items-center gap-1">
              <span>{post.view_count} {t('common.views')}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {post.tags.map((tag) => (
              <Link key={tag.id} to={`/blog?tag=${tag.slug}`}>
                <Badge variant="secondary" className="hover:bg-secondary/80">
                  {tag.name}
                </Badge>
              </Link>
            ))}
          </div>
        </header>

        {/* Cover Image */}
        {post.cover_image && (
          <CoverImage
            src={post.cover_image}
            alt={post.title}
            className="w-full aspect-[16/10] max-h-[520px] rounded-lg mb-8"
          />
        )}

        {/* Post Content */}
        <div className="prose prose-neutral dark:prose-invert max-w-none mb-8">
          <Markdown content={post.content} />
        </div>

        {/* Actions */}
        <div className="flex items-center gap-4 py-4 border-t">
          <Button variant={liked ? "default" : "outline"} onClick={handleLike} data-testid="like-btn">
            <Heart className={`mr-2 h-4 w-4 ${liked ? "fill-red-500 text-red-500" : ""}`} />
            {liked ? t('blogPost.liked') : t('blogPost.like')} ({post.like_count})
          </Button>
          <div className="flex items-center text-muted-foreground">
            <MessageCircle className="mr-2 h-4 w-4" />
            {t('blogPost.comments', { count: comments.length })}
          </div>
        </div>
      </article>

      {/* Comments Section */}
      <section className="max-w-4xl mx-auto" data-testid="comments-section">
        <Card>
          <CardHeader>
            <CardTitle>{t('blogPost.comments', { count: comments.length })}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Comment Form */}
            {isAuthenticated ? (
              <form onSubmit={handleSubmitComment} className="space-y-4">
                <Textarea
                  placeholder={t('blogPost.writeComment')}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  rows={4}
                  data-testid="comment-textarea"
                />
                <Button type="submit" disabled={!commentText.trim()} data-testid="comment-submit-btn">
                  {t('blogPost.postComment')}
                </Button>
              </form>
            ) : (
              <p className="text-muted-foreground">
                <Link to="/login" className="text-primary hover:underline" data-testid="comment-login-link">
                  login
                </Link>{' '}
                to comment.
              </p>
            )}

            {/* Comments List */}
            <div className="space-y-4 pt-4 border-t">
              {comments.length === 0 ? (
                <p className="text-muted-foreground text-center py-4">
                  {t('blogPost.noCommentsYet')}
                </p>
              ) : (
                comments.map((comment) => (
                  <CommentItem key={comment.id} comment={comment} />
                ))
              )}
            </div>
            {comments.length < commentTotal && (
              <div className="mt-4 text-center">
                <Button
                  variant="outline"
                  onClick={() => fetchComments(commentPage + 1)}
                  disabled={loadingMore}
                  data-testid="load-more-comments-btn"
                >
                  {loadingMore ? t('common.loading') : t('blogPost.loadMoreComments')}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function CommentItem({ comment }: { comment: CommentType }) {
  const formatDate = (dateString: string) => formatDay(dateString);

  const getAuthorName = () => {
    if (comment.author) {
      return comment.author.username;
    }
    return comment.author_name || 'Anonymous';
  };

  return (
    <div className="border rounded-lg p-4">
      <div className="flex items-center gap-3 mb-2">
        <div className="font-semibold">{getAuthorName()}</div>
        <div className="text-sm text-muted-foreground">{formatDate(comment.created_at)}</div>
      </div>
      <p className="text-sm">{comment.content}</p>
      {comment.replies && comment.replies.length > 0 && (
        <div className="mt-4 ml-6 space-y-3">
          {comment.replies.map((reply) => (
            <CommentItem key={reply.id} comment={reply} />
          ))}
        </div>
      )}
    </div>
  );
}
