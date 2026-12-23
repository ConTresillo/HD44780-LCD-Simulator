import { expect, it } from 'vitest';
import { Feed } from '../src/state/feed';

it('hands over items added before and while it is read, then ends', async () => {
  const feed = new Feed<number>();
  feed.add(1, 2);
  setTimeout(() => { feed.add(3); setTimeout(() => { feed.add(4); feed.end(); }, 5); }, 5);
  const got: number[] = [];
  for await (const n of feed) got.push(n);
  expect(got).toEqual([1, 2, 3, 4]);
});
