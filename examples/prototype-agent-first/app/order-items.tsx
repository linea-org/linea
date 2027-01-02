import { ProductArt, type ProductArtName } from "linea-demo-kit"

const pictures: [product: string, picture: ProductArtName][] = [
  ["Stoneware vase", "vase"],
  ["Linen lamp shade", "shade"],
  ["Brass arc lamp", "lamp"],
  ["Warm bulb", "bulb"],
  ["Wool throw", "throw"],
]

/** The products of an order, drawn and by name. */
export function OrderItems({ items }: Readonly<{ items: string }>) {
  return (
    <p className="order-items">
      {pictures
        .filter(([product]) => items.includes(product))
        .map(([product, picture]) => (
          <ProductArt key={product} name={picture} />
        ))}
      <span>{items}</span>
    </p>
  )
}
