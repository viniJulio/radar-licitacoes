// Ponto de entrada do Worker publicado (wrangler.worker.jsonc e wrangler.completo.jsonc).
// Depende de .generated/ativos.json, criado por `npm run ativos` a partir de public/.
import site from '../.generated/ativos.json';
import { criarWorker } from './roteador.js';

export default criarWorker(site);
