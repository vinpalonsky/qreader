export interface Brand {
  name: string;
  /** Words that stand for the brand inside an address, in lower case. */
  words: string[];
  /** The first word written with hyphens, as imitations often do. */
  hyphenated?: string;
  /**
   * Its real sites. `word.com`, `word.org`, `word.net` and country endings such as
   * `word.es` or `word.co.uk` already count as real and aren't listed.
   */
  sites?: string[];
  /** Has one site for the whole world, so `coinbase.com.mw` or `discord.et` belongs to someone else. */
  isWorldwide?: boolean;
}

/** Often imitated brands whose names aren't everyday words, which would cause false alarms. */
export const BRANDS: Brand[] = [
  { name: "PayPal", words: ["paypal"], hyphenated: "pay-pal", sites: ["paypalobjects.com", "paypal-community.com"] },
  {
    name: "Google",
    words: ["google", "gmail"],
    sites: [
      "google-analytics.com",
      "googleapis.com",
      "googleusercontent.com",
      "googletagmanager.com",
      "googlevideo.com",
      "googlesource.com",
      "withgoogle.com",
      "google.dev",
    ],
  },
  {
    name: "Microsoft",
    words: ["microsoft", "microsoftonline", "office365", "onedrive"],
    sites: ["microsoft365.com", "microsoftstore.com", "cloud.microsoft"],
  },
  { name: "Apple", words: ["apple", "icloud", "appleid"], sites: ["apple.news", "icloud-content.com"] },
  {
    name: "Amazon",
    words: ["amazon"],
    sites: ["amazonaws.com", "amazon.jobs", "amazon.dev", "amazonpay.com", "media-amazon.com", "ssl-images-amazon.com"],
  },
  { name: "Netflix", words: ["netflix"], sites: ["netflixtechblog.com"] },
  { name: "Facebook", words: ["facebook"], hyphenated: "face-book", sites: ["facebookmail.com"] },
  { name: "Instagram", words: ["instagram"], sites: ["cdninstagram.com"], isWorldwide: true },
  { name: "WhatsApp", words: ["whatsapp"], isWorldwide: true },
  { name: "TikTok", words: ["tiktok"], sites: ["tiktokcdn.com", "tiktokv.com"], isWorldwide: true },
  { name: "LinkedIn", words: ["linkedin"] },
  { name: "Telegram", words: ["telegram"], sites: ["telegram.me", "telegram.dog"], isWorldwide: true },
  { name: "Spotify", words: ["spotify"], sites: ["spotifycdn.com"] },
  {
    name: "Discord",
    words: ["discord"],
    sites: ["discordapp.com", "discordstatus.com", "discord.gg", "discord.dev", "discord.new", "discord.gift", "discord.media"],
    isWorldwide: true,
  },
  { name: "Twitter", words: ["twitter"], isWorldwide: true },
  { name: "YouTube", words: ["youtube"], sites: ["youtube-nocookie.com", "youtubekids.com", "youtubeeducation.com"] },
  { name: "Yahoo", words: ["yahoo"], sites: ["yahooapis.com", "yahooinc.com"] },
  { name: "Steam", words: ["steamcommunity", "steampowered"], isWorldwide: true },
  { name: "Roblox", words: ["roblox"], sites: ["roblox.cn", "robloxlabs.com"], isWorldwide: true },
  { name: "eBay", words: ["ebay"], sites: ["ebayimg.com", "ebaystatic.com"] },
  { name: "Walmart", words: ["walmart"], sites: ["walmartimages.com"] },
  { name: "Mercado Libre", words: ["mercadolibre", "mercadolivre"], hyphenated: "mercado-libre" },
  { name: "Mercado Pago", words: ["mercadopago"], hyphenated: "mercado-pago" },
  { name: "Airbnb", words: ["airbnb"] },
  { name: "DHL", words: ["dhl"] },
  { name: "FedEx", words: ["fedex"] },
  { name: "USPS", words: ["usps"] },
  { name: "Royal Mail", words: ["royalmail"], hyphenated: "royal-mail" },
  { name: "Santander", words: ["santander"], sites: ["santanderbank.com", "bancosantander.es"] },
  { name: "BBVA", words: ["bbva"] },
  { name: "HSBC", words: ["hsbc"] },
  { name: "Barclays", words: ["barclays"] },
  { name: "Wells Fargo", words: ["wellsfargo"], hyphenated: "wells-fargo" },
  { name: "Citibank", words: ["citibank"] },
  { name: "Bank of America", words: ["bankofamerica"], hyphenated: "bank-of-america" },
  { name: "Revolut", words: ["revolut"] },
  { name: "Coinbase", words: ["coinbase"], isWorldwide: true },
  { name: "Binance", words: ["binance"], sites: ["binance.vision", "binance.us", "binance.me"], isWorldwide: true },
  { name: "MetaMask", words: ["metamask"], sites: ["metamask.io"], isWorldwide: true },
  { name: "Trezor", words: ["trezor"], sites: ["trezor.io"], isWorldwide: true },
  { name: "KuCoin", words: ["kucoin"], isWorldwide: true },
  { name: "OpenSea", words: ["opensea"], sites: ["opensea.io"], isWorldwide: true },
  { name: "Uniswap", words: ["uniswap"], isWorldwide: true },
  { name: "PancakeSwap", words: ["pancakeswap"], sites: ["pancakeswap.finance"], isWorldwide: true },
  { name: "Dropbox", words: ["dropbox"], sites: ["dropboxusercontent.com"] },
  { name: "DocuSign", words: ["docusign"] },
  { name: "Adobe", words: ["adobe"], sites: ["adobelogin.com", "adobeaemcloud.com"] },
];

/** Words that scam addresses put next to a brand to sound official, in English, Spanish and Portuguese. */
export const BAIT_WORDS = [
  "account", "accounts", "airdrop", "alert", "alerts", "auth", "bank", "banking", "billing", "bonus", "claim", "confirm",
  "confirmation", "customer", "customs", "delivery", "findmy", "giftcard", "help", "helpdesk", "id", "invoice", "locked",
  "login", "logon", "nitro", "official", "parcel", "password", "pay", "payment", "payments", "prize", "recover",
  "recovery", "redelivery", "refund", "renew", "renewal", "reset", "reward", "rewards", "secure", "security", "service",
  "services", "signin", "support", "suspended", "tracking", "unlock", "update", "validation", "verification", "verified",
  "verify", "wallet", "web", "winner",
  "acceso", "actualizar", "ayuda", "cliente", "clientes", "confirmar", "cuenta", "entrega", "envio", "factura", "ingresar",
  "ingreso", "pago", "pagos", "paquete", "premio", "premios", "reembolso", "seguridad", "soporte", "validar",
  "verificacion", "verificar",
  "acesso", "ajuda", "atualizar", "conta", "fatura", "pagamento", "seguranca", "suporte", "verificacao",
];
