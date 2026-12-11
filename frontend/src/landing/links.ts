import deployment from "../../../deployments/preprod.json";

export { deployment };

export const NETWORK = deployment.network;
export const GITHUB = "https://github.com/ahmadstiff/termul";
export const APP_URL = "/app/";

export const githubFile = (path: string) => `${GITHUB}/blob/master/${path}`;

const CARDANOSCAN = "https://preprod.cardanoscan.io";
export const scanAddress = (address: string) => `${CARDANOSCAN}/address/${address}`;
export const scanPolicy = (policy: string) => `${CARDANOSCAN}/tokenPolicy/${policy}`;
/** Accepts a bare hash or a `<hash>#<index>` UTxO reference. */
export const scanTransaction = (ref: string) => `${CARDANOSCAN}/transaction/${ref.split("#")[0]}`;

/** Which of `count` steps a 0..1 scroll progress falls in, clamped to the last one. */
export function stepAt(progress: number, count: number) {
  return Math.min(count - 1, Math.max(0, Math.floor(progress * count)));
}
