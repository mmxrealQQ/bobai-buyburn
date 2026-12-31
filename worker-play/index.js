// bobai-play: a builder's game on its own address, closed off from brainonbnb.com (2026-12-31). Everything is in play.js;
// this worker holds no key, no wallet and no binding to anything else of the project.
import { handlePlay } from './play.js';

export default { fetch: (request, env) => handlePlay(request, env) };
