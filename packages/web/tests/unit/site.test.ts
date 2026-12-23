import assert from "node:assert/strict";
import { test } from "node:test";
import { linkTo } from "../../components/site/field";

test("a source's line always ends on the edge of the answer, wherever the source stands", () => {
  const card = { left: 890, right: 1650, top: 450, bottom: 648 };
  for (let a = 0; a <= 2540; a += 20)
    for (let y = 420; y <= 1200; y += 20) {
      const { from, to } = linkTo(a, y, card, 50);
      const onSide = (to[0] === card.left || to[0] === card.right) && to[1] >= card.top && to[1] <= card.bottom;
      const onBottom = to[1] === card.bottom && to[0] >= card.left && to[0] <= card.right;
      assert.ok(onSide || onBottom, `source at ${a},${y} ends at ${to}`);
      if (onSide) assert.ok(from[0] < card.left || from[0] > card.right, `source at ${a},${y} starts under the answer`);
    }
});
