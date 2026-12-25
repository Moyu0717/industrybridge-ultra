/* IndustryBridge · the telephone room: a phone for each agent of the call (agents/desk-room.js). The receiver is up while
 * the agent works. */
import { K } from '../agents/cafe-scene.js';
import { mountDeskRoom } from '../agents/desk-room.js';

function telephone(g, x, y, on) {
  g.r('rgba(42,29,24,.35)', x + 1, y + 17, 26, 2);
  g.r(K.ink, x + 4, y + 6, 20, 12); g.r('#2f463b', x + 5, y + 7, 18, 10); g.r('#456252', x + 5, y + 7, 18, 2);
  g.e(K.ink, x + 14, y + 12, 5, 4); g.e('#efe2c0', x + 14, y + 12, 4, 3); g.e('#2f463b', x + 14, y + 12, 1, 1);
  const lift = on ? 4 : 0;   // the receiver is up while the agent works
  g.r(K.ink, x, y + 1 - lift, 28, 5); g.r('#3b574a', x + 1, y + 2 - lift, 26, 3); g.r('#5d7f6c', x + 1, y + 2 - lift, 26); g.r(K.ink, x, y + 5 - lift, 7, 3); g.r(K.ink, x + 21, y + 5 - lift, 7, 3);
}
export const mountRoom = (el, o) => mountDeskRoom(el, { ...o, thing: telephone });
