'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FileText, Newspaper } from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { WidgetSize } from '@/lib/widgets/types';

import {
  widgetDetailClassName,
  WidgetEmpty,
  WidgetItemIcon,
  widgetLinkClassName,
  widgetListClassName,
  WidgetLoading,
  widgetRowClassName,
  widgetTitleClassName,
} from './WidgetContent';

interface NewsItem {
  id: string;
  title: string;
  preview?: string | null;
}

interface NewsResponseItem extends NewsItem {
  description?: string;
}
interface Props {
  size: WidgetSize;
}

export default function NewsWidget({ size }: Props) {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<NewsResponseItem[] | { data?: NewsResponseItem[] }>('/api/news')
      .then((res) => {
        const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
        const mapped = list.map((item) => ({
          id: String(item.id),
          title: item.title,
          preview:
            item.preview ||
            (item.description
              ? item.description
                  .replace(/<[^>]*>/g, ' ')
                  .replace(/\s+/g, ' ')
                  .trim()
              : null),
        }));
        setNews(mapped);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <WidgetLoading rows={3} />;
  if (failed) return <WidgetEmpty icon={Newspaper}>News could not be loaded.</WidgetEmpty>;
  if (!news.length) return <WidgetEmpty icon={Newspaper}>No school news yet.</WidgetEmpty>;

  return (
    <ul className={widgetListClassName}>
      {news.slice(0, size === '2x2' ? 4 : 8).map((item) => (
        <li key={item.id}>
          <Link
            href={'/news?id=' + encodeURIComponent(item.id)}
            className={cn(widgetRowClassName, widgetLinkClassName)}
          >
            <WidgetItemIcon icon={FileText} />
            <div className="min-w-0 flex-1">
              <p className={cn(widgetTitleClassName, 'line-clamp-2')}>{item.title}</p>
              {item.preview && (
                <p className={cn(widgetDetailClassName, 'mt-1 line-clamp-2')}>{item.preview}</p>
              )}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
