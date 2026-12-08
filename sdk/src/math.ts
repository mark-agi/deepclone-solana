export const BPS_DENOMINATOR = 10_000n;

export function splitBps(amount: bigint, bps: number): bigint {
  return (amount * BigInt(bps)) / BPS_DENOMINATOR;
}

export function computeCreationCost(
  initialCost: bigint,
  halvingInterval: bigint,
  totalClones: bigint
): { epoch: bigint; cost: bigint; clonesUntilNextHalving: bigint } {
  const epoch = totalClones / halvingInterval;
  const cost = epoch >= 64n ? 1n : initialCost >> epoch > 1n ? initialCost >> epoch : 1n;
  const nextBoundary = (epoch + 1n) * halvingInterval;
  const clonesUntilNextHalving = nextBoundary - totalClones;
  return { epoch, cost, clonesUntilNextHalving };
}

export function safeBurnAmount(
  currentSupply: bigint,
  requestedBurn: bigint,
  minFloor: bigint
): { actualBurn: bigint; overflowRedirect: bigint } {
  const burnable = currentSupply > minFloor ? currentSupply - minFloor : 0n;
  const actualBurn = requestedBurn < burnable ? requestedBurn : burnable;
  const overflowRedirect = requestedBurn - actualBurn;
  return { actualBurn, overflowRedirect };
}

export function constantProductOut(
  amountIn: bigint,
  reserveIn: bigint,
  reserveOut: bigint
): bigint {
  if (amountIn <= 0n || reserveIn <= 0n || reserveOut <= 0n) return 0n;
  return (amountIn * reserveOut) / (reserveIn + amountIn);
}

export function quoteStableToDclone(
  amountInStable: bigint,
  stableReserve: bigint,
  dcloneReserve: bigint,
  feeBps: number
): bigint {
  const fee = splitBps(amountInStable, feeBps);
  const netIn = amountInStable - fee;
  return constantProductOut(netIn, stableReserve, dcloneReserve);
}

export function quoteBuyClone(
  amountInDclone: bigint,
  dcloneReserve: bigint,
  cloneReserve: bigint,
  tradeFeeBps: number
): { cloneOut: bigint; creatorFee: bigint; burnReq: bigint } {
  const fee = splitBps(amountInDclone, tradeFeeBps);
  const netIn = amountInDclone - fee;
  const creatorFee = fee / 2n;
  const burnReq = fee - creatorFee;
  const cloneOut = constantProductOut(netIn, dcloneReserve, cloneReserve);
  return { cloneOut, creatorFee, burnReq };
}

export function quoteSellClone(
  amountInClone: bigint,
  cloneReserve: bigint,
  dcloneReserve: bigint,
  tradeFeeBps: number
): { netDcloneOut: bigint; creatorFee: bigint; burnReq: bigint } {
  const grossOut = constantProductOut(amountInClone, cloneReserve, dcloneReserve);
  const fee = splitBps(grossOut, tradeFeeBps);
  const netDcloneOut = grossOut - fee;
  const creatorFee = fee / 2n;
  const burnReq = fee - creatorFee;
  return { netDcloneOut, creatorFee, burnReq };
}

export function formatUnits(raw: bigint, decimals: number, maxFrac = 4): string {
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const frac = raw % base;
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (frac === 0n || maxFrac === 0) return wholeStr;
  const fracStr = frac
    .toString()
    .padStart(decimals, "0")
    .slice(0, maxFrac)
    .replace(/0+$/, "");
  return fracStr ? `${wholeStr}.${fracStr}` : wholeStr;
}

export function parseUnits(human: string, decimals: number): bigint {
  const trimmed = human.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid numeric string: ${human}`);
  }
  const [intPart, fracPart = ""] = trimmed.split(".");
  const padded = fracPart.slice(0, decimals).padEnd(decimals, "0");
  return BigInt(intPart) * 10n ** BigInt(decimals) + BigInt(padded || "0");
}
