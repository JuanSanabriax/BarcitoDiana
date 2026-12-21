import type { Product } from '../types/domain';

export const STUDIO_IMAGES = {
  corona: '/src/assets/images/studio_corona_beer_1797799775230.jpg',
  nationalBeer: '/src/assets/images/studio_national_beer_1797799774194.jpg',
  whisky: '/src/assets/images/studio_whisky_bottle_1797799776125.jpg',
  rum: '/src/assets/images/studio_rum_bottle_1797799776167.jpg',
  wineAguardiente: '/src/assets/images/studio_wine_aguardiente_1797799777097.jpg',
  water: '/src/assets/images/studio_water_sparkling_1797799776272.jpg',
} as const;

export function getDefaultProductImage(
  product: Pick<Product, 'name' | 'brand' | 'category' | 'subCategory'>,
): string {
  const haystack = `${product.name} ${product.brand} ${product.subCategory}`.toLowerCase();

  if (haystack.includes('corona')) return STUDIO_IMAGES.corona;
  if (
    haystack.includes('club') ||
    haystack.includes('pilsener') ||
    haystack.includes('heineken') ||
    haystack.includes('stella') ||
    product.category === 'cerveza'
  ) {
    return STUDIO_IMAGES.nationalBeer;
  }
  if (haystack.includes('whisky') || haystack.includes('whiskey') || haystack.includes('glengold')) {
    return STUDIO_IMAGES.whisky;
  }
  if (haystack.includes('ron') || haystack.includes('abuelo') || haystack.includes('san miguel')) {
    return STUDIO_IMAGES.rum;
  }
  if (
    haystack.includes('agua') ||
    haystack.includes('guitig') ||
    haystack.includes('güitig') ||
    haystack.includes('mineral') ||
    haystack.includes('cola') ||
    haystack.includes('gaseosa') ||
    product.category === 'bebida'
  ) {
    return STUDIO_IMAGES.water;
  }
  return STUDIO_IMAGES.wineAguardiente;
}

export function sortProductsByOrder<T extends { order?: number; name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ao = typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : 9999;
    const bo = typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : 9999;
    if (ao !== bo) return ao - bo;
    return a.name.localeCompare(b.name, 'es');
  });
}
