/** ვარიანტის მოკლე სახელი: "შავი / 256 GB". suffix 'En' — თარგმანი; რაც არ ითარგმნა, ქართულად რჩება */
const variantLabel = (variant, suffix = '') => (variant?.options || []).map((o) => o[`value${suffix}`] || o.value).join(' / ');

module.exports = { variantLabel };
