import { UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function PostAuthor({ username }: { username?: string }) {
  const { t } = useTranslation();
  const name = username?.trim();
  if (!name) return null;

  return (
    <span className="inline-flex min-w-0 items-center gap-1" data-testid="post-author">
      <UserRound className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="[overflow-wrap:anywhere]">{t('blog.byline', { name })}</span>
    </span>
  );
}
