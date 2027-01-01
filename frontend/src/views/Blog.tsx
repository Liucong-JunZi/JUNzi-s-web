import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MotionLink as Link } from '../components/MotionLink';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../hooks/usePageMeta';
import { formatDay } from '../lib/date';
import '../i18n';
import { postsAPI } from '../api';
import type { Post } from '../types';
import { ssrValue } from '../ssr/data';
import { CoverImage } from '../components/CoverImage';
import { PostAuthor } from '../components/PostAuthor';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { Button } from '../components/ui/button';
import { Search, Calendar, Rss } from 'lucide-react';

export function Blog() {
  const { t } = useTranslation();
  usePageMeta({ title: t('blog.title'), canonical: 'https://junziliucong.online/blog' });
  const [searchParams, setSearchParams] = useSearchParams();
  const seeded = ssrValue('posts');
  const [posts, setPosts] = useState<Post[]>(() => (seeded?.posts as Post[] | undefined) ?? []);
  const [loading, setLoading] = useState(() => !seeded);
  const [total, setTotal] = useState(() => seeded?.total ?? 0);
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const limit = 10;

  const tag = searchParams.get('tag') || undefined;
  const categoryId = searchParams.get('category_id') || undefined;

  const fetchPosts = useCallback(async () => {
    if (!seeded || page !== 1 || submittedSearch || tag || categoryId) setLoading(true);
    try {
      const response = await postsAPI.getAll({
        page,
        limit,
        tag,
        category_id: categoryId,
        search: submittedSearch || undefined,
      });
      setPosts(response.posts);
      setTotal(response.total);
    } catch (error) {
      console.error('Failed to fetch posts:', error);
    } finally {
      setLoading(false);
    }
  }, [page, submittedSearch, tag, categoryId, seeded]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSubmittedSearch(searchQuery);
  };

  const formatDate = (dateString: string) => formatDay(dateString);

  const totalPages = Math.ceil(total / limit);

  return (
    <div className="container mx-auto px-4 py-12" data-testid="blog-page" data-display-headings>
      {/* Header */}
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-4xl font-bold mb-4">{t('blog.title')}</h1>
          <p className="text-muted-foreground">
            {t('blog.description')}
          </p>
        </div>
        <a
          href="/feed.xml"
          className="inline-flex w-fit items-center gap-2 rounded-md border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
        >
          <Rss className="h-4 w-4" aria-hidden="true" />
          {t('blog.rssSubscribe')}
        </a>
      </div>

      {/* Search and Filter */}
      <div className="mb-8 flex flex-col md:flex-row gap-4">
        <form onSubmit={handleSearch} className="flex-1 flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder={t('blog.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
              data-testid="blog-search-input"
            />
          </div>
          <Button type="submit" data-testid="blog-search-btn">{t('blog.searchBtn')}</Button>
        </form>
        {(tag || categoryId) && (
          <Button
            variant="outline"
            onClick={() => {
              setSearchParams({});
              setSearchQuery('');
              setPage(1);
            }}
            data-testid="clear-filter-btn"
          >
            {t('blog.clearFilter')}{tag ? `: ${tag}` : ''}
          </Button>
        )}
      </div>

      {/* Posts Grid */}
      {loading ? (
        <div className="text-center py-12">{t('common.loading')}</div>
      ) : posts.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-muted-foreground">{t('blog.noPostsFound')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          {posts.map((post) => (
            <Link key={post.id} to={`/blog/${post.slug}`} data-testid="post-card">
              <Card className="h-full hover:shadow-lg transition-shadow cursor-pointer">
                {post.cover_image && (
                  <CoverImage
                    src={post.cover_image}
                    alt={post.title}
                    className="w-full aspect-[16/10] rounded-t-lg"
                  />
                )}
                <CardHeader>
                  <CardTitle className="display-title line-clamp-2">{post.title}</CardTitle>
                  <CardDescription className="line-clamp-3">
                    {post.summary || post.content.substring(0, 150)}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2 mb-4">
                    {post.tags.slice(0, 3).map((tag) => (
                      <Badge key={tag.id} variant="secondary">
                        {tag.name}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
                    <PostAuthor username={post.author?.username} />
                    <div className="flex items-center gap-1">
                      <Calendar className="h-4 w-4" />
                      <span>{formatDate(post.created_at)}</span>
                    </div>
                    <div className="ml-auto flex items-center gap-4">
                      <span>{post.view_count} {t('common.views')}</span>
                      <span>{post.like_count} {t('common.likes')}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex justify-center gap-2">
          <Button
            variant="outline"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
            data-testid="pagination-prev"
          >
            {t('common.previous')}
          </Button>
          <div className="flex items-center px-4">
            {t('blog.pageOf', { page, total: totalPages })}
          </div>
          <Button
            variant="outline"
            disabled={page === totalPages}
            onClick={() => setPage(page + 1)}
            data-testid="pagination-next"
          >
            {t('common.next')}
          </Button>
        </div>
      )}
    </div>
  );
}
