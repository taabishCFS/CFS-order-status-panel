import LegacyButton from './LegacyButton.jsx';
import { pageItems } from './orderList';

// Page buttons: a window of five numbers, then Next and All. Used by both order lists.
export default function Pager({ page, pageCount, all, onPage, onAll }) {
  return (
    <s-stack direction="inline" gap="small-200" alignItems="center">
      <s-text>Page:</s-text>
      {pageItems(all ? 0 : page, pageCount).map((item) => {
        if (item === 'next') return all ? null : <LegacyButton tone="navy" key="next" onClick={() => onPage(page + 1)}>Next</LegacyButton>;
        if (item === 'all') return !onAll ? null : <LegacyButton tone="navy" key="all" variant={all ? 'primary' : 'secondary'} onClick={onAll}>All</LegacyButton>;
        return <LegacyButton tone="navy" key={item} variant={!all && item === page ? 'primary' : 'secondary'} onClick={() => onPage(item)}>{String(item)}</LegacyButton>;
      })}
    </s-stack>
  );
}
