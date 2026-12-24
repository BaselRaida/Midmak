const NAMES: Record<string, [string, string]> = {
  BTC: ['بيتكوين', 'Bitcoin'], ETH: ['إيثيريوم', 'Ethereum'], SOL: ['سولانا', 'Solana'], BNB: ['بي إن بي', 'BNB'],
  XRP: ['ريبل', 'XRP'], ADA: ['كاردانو', 'Cardano'], DOGE: ['دوجكوين', 'Dogecoin'], AVAX: ['أفالانش', 'Avalanche'],
  LINK: ['تشين لينك', 'Chainlink'], DOT: ['بولكادوت', 'Polkadot'], TRX: ['ترون', 'TRON'], TON: ['تون', 'Toncoin'],
  LTC: ['لايتكوين', 'Litecoin'], NEAR: ['نير', 'NEAR'], ATOM: ['كوزموس', 'Cosmos'], UNI: ['يوني سواب', 'Uniswap'],
  APT: ['أبتوس', 'Aptos'], ARB: ['أربيتروم', 'Arbitrum'], OP: ['أوبتيميزم', 'Optimism'], SUI: ['سوي', 'Sui'],
  INJ: ['إنجكتيف', 'Injective'], FIL: ['فايل كوين', 'Filecoin'], ICP: ['إنترنت كمبيوتر', 'Internet Computer'],
  HBAR: ['هيدرا', 'Hedera'], XLM: ['ستيلر', 'Stellar'], ALGO: ['ألغوراند', 'Algorand'], AAVE: ['آفي', 'Aave'],
  SHIB: ['شيبا إينو', 'Shiba Inu'], PEPE: ['بيبي', 'Pepe'], RENDER: ['ريندر', 'Render'], FET: ['فيتش', 'Fetch.ai'],
  TAO: ['بيتنسور', 'Bittensor'], SEI: ['سي', 'Sei'], TIA: ['سيليستيا', 'Celestia'], ETC: ['إيثيريوم كلاسيك', 'Ethereum Classic'],
  BCH: ['بيتكوين كاش', 'Bitcoin Cash'], GRT: ['ذا غراف', 'The Graph'], ONDO: ['أوندو', 'Ondo'], WLD: ['وورلد كوين', 'Worldcoin'],
};
export const SYMBOLS = Object.keys(NAMES);
export const coinName = (s: string, lang: 'ar' | 'en') => NAMES[s]?.[lang === 'ar' ? 0 : 1] ?? '';
export const cleanSymbol = (s: string) => {
  const c = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length > 4 && c.endsWith('USDT') ? c.slice(0, -4) : c;
};
