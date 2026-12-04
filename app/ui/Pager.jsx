import LegacyButton from './LegacyButton.jsx';
import { pageItems } from './orderList';

// Page buttons: a window of five numbers, then Next and All. Used by both order lists.
export default function Pager({ page, pageCount, all, onPage, onAll }) {
  return (
    <s-stack direction="inline" gap="small-200" alignItems="center">
      <s-text>Page:</s-text>
      {pageItems(all ? 0 : page, pageCount).map((item) => {
        if (item === 'next') return all ? null : <LegacyButton tone="navy" key="next" onClick={() => onPage(page + 1)}>Next</LegacyButton>;
        if (item === 'all') return !onAll ? null : <LegacyButton tone={all ? 'navy' : 'grey'} key="all" onClick={onAll}>All</LegacyButton>;
        return <LegacyButton tone={!all && item === page ? 'navy' : 'grey'} key={item} onClick={() => onPage(item)}>{String(item)}</LegacyButton>;
      })}
    </s-stack>
  );
}
