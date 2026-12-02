export function validateRequestPhotos(photos: File[], { min = 0, max = 3 } = {}): string | null {
  if (photos.length < min || photos.length > max) return min ? 'Приложите от 1 до 3 фотографий' : 'Не более 3 фотографий';
  for (const photo of photos) {
    if (photo.size === 0) return 'Файл пуст';
    if (photo.size > 10 * 1024 * 1024) return 'Файл слишком большой (максимум 10 МБ)';
    if (!/\.(jpe?g|jfif|png)$/i.test(photo.name) || (photo.type && !['image/jpeg', 'image/png'].includes(photo.type))) {
      return 'Поддерживаются только JPEG и PNG';
    }
  }
  return null;
}
