// „ახლავე ყიდვა" — ერთი ხაზი checkout-ისთვის; კალათისგან დამოუკიდებელი, მხოლოდ ამ ჩანართში
const KEY = 'buyNow';
export const saveBuyNow = (line) => sessionStorage.setItem(KEY, JSON.stringify(line));
export const clearBuyNow = () => sessionStorage.removeItem(KEY);
export const readBuyNow = () => {
  try {
    const line = JSON.parse(sessionStorage.getItem(KEY));
    return line?.productId ? line : null;
  } catch {
    return null;
  }
};
