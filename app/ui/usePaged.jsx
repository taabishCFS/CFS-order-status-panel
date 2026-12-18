import { useEffect, useState } from 'react';
import Pager from './Pager.jsx';
import { rangeText } from './orderList';

export const LIST_PAGE = 20;

/** Splits a long list into pages of 20: { items, page, pageCount, total, size, setPage }. Goes back to page 1 when the list changes length. */
export function usePaged(list, size = LIST_PAGE) {
  const [page, setPage] = useState(1);
  const total = list.length;
  const pageCount = Math.max(1, Math.ceil(total / size));
  useEffect(() => { setPage(1); }, [total]);
  const at = Math.min(page, pageCount);
  return { items: list.slice((at - 1) * size, at * size), page: at, pageCount, total, size, setPage };
}

/** "1 - 20 Records Of 47" and the page buttons; nothing when the list fits one page. */
export function PageBar({ pg }) {
  if (pg.pageCount <= 1) return null;
  return (
    <s-stack direction="inline" gap="base" alignItems="center">
      <s-text>{rangeText(pg.page, pg.size, pg.total, false)}</s-text>
      <Pager page={pg.page} pageCount={pg.pageCount} all={false} onPage={pg.setPage} />
    </s-stack>
  );
}
