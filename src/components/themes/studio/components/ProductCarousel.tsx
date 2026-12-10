import React from "react";
import { ProductCard } from "./ProductCard";
import { HorizontalCarousel } from "./HorizontalCarousel";

interface Product {
  id: string;
  slug: string;
  title: string;
  coverUrl: string | null;
  price: string | number;
  storeId?: string;
}

interface ProductCarouselProps {
  title: string;
  storeSlug: string;
  products: Product[];
  indicatorType?: "BAR" | "ICON" | "NONE";
  iconName?: string | null;
  iconColor?: string | null;
  natal?: boolean;
}

export function ProductCarousel({
  title,
  storeSlug,
  products,
  indicatorType = "BAR",
  iconName,
  iconColor,
  natal = false,
}: ProductCarouselProps) {
  if (products.length === 0) return null;

  const countBadge = `${products.length} produto${products.length !== 1 ? 's' : ''}`;

  return (
    <HorizontalCarousel
      title={title}
      subtitle={countBadge}
      indicatorType={indicatorType}
      iconName={iconName}
      iconColor={iconColor}
      natal={natal}
    >
      {products.map(product => (
        <div key={product.id} className="snap-start shrink-0">
          <ProductCard storeSlug={storeSlug} product={product} className="w-32 sm:w-36 md:w-44" />
        </div>
      ))}
    </HorizontalCarousel>
  );
}
