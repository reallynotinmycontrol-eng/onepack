import ShopLayout from "./(shop)/layout";
import ShopNotFound from "./(shop)/not-found";

/** Unknown URLs (outside any route) get the shop's not-found page with the usual header and footer. */
export default function NotFound() {
  return (
    <ShopLayout params={Promise.resolve({})}>
      <ShopNotFound />
    </ShopLayout>
  );
}
