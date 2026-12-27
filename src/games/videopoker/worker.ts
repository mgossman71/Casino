import { bestHold } from './rules';
self.onmessage = (e: MessageEvent) => { const { hand, game, id } = e.data; (self as unknown as Worker).postMessage({ id, ...bestHold(hand, game) }); };
