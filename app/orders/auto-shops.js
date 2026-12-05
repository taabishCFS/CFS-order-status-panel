// The shops the automatic jobs may write to (env AUTO_ALLOCATE_SHOPS, comma separated). Empty means none.
export const autoShops = (env = process.env) => (env.AUTO_ALLOCATE_SHOPS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
export const isAutoShop = (shop, env = process.env) => autoShops(env).includes(shop);
