export const UNLIMITED_CREDITS = 'unlimited';

export function createCreditWallet(input={}) {
  const mode=input.mode==='metered'?'metered':UNLIMITED_CREDITS;
  return {
    mode,
    balance:mode===UNLIMITED_CREDITS?null:Math.max(0,Number(input.balance)||0),
    consumedCoins:Math.max(0,Number(input.consumedCoins)||0),
    inputTokens:Math.max(0,Number(input.inputTokens)||0),
    outputTokens:Math.max(0,Number(input.outputTokens)||0)
  };
}

export function coinsForUsage(usage={}) {
  const tokens=Math.max(0,Number(usage.input_tokens)||0)+Math.max(0,Number(usage.output_tokens)||0);
  return tokens?Math.max(1,Math.ceil(tokens/1000)):0;
}

export function applyCreditUsage(wallet,usage={}) {
  const current=createCreditWallet(wallet),coins=coinsForUsage(usage);
  return {
    ...current,
    balance:current.mode===UNLIMITED_CREDITS?null:Math.max(0,current.balance-coins),
    consumedCoins:current.consumedCoins+coins,
    inputTokens:current.inputTokens+Math.max(0,Number(usage.input_tokens)||0),
    outputTokens:current.outputTokens+Math.max(0,Number(usage.output_tokens)||0)
  };
}

export const creditLabel = wallet => createCreditWallet(wallet).mode===UNLIMITED_CREDITS?'∞ 무제한':`${createCreditWallet(wallet).balance} 코인`;
