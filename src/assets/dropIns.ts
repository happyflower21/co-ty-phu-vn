// Models, portraits, icons and music that somebody may put into public/, see public/ASSETS_README.txt. All of them are optional.

/** Known when the page is built, so nobody ever asks the server for a file that is not there. */
const FILES = Object.keys(import.meta.glob(['/public/models/*.glb', '/public/{avatars,icons}/*.{webp,png}', '/public/audio/*.mp3']))

export const MODEL_NAMES = [
  ...(['robot', 'cub', 'pho', 'phin', 'dragon', 'cyclo'] as const),
  ...(['go-gate', 'parking-pavilion', 'landmark81', 'house-lv1', 'house-lv2', 'hotel-lv3', 'for-sale-sign'] as const),
]

/** Where to load a file from, or null when nobody has put it there. */
export const dropIn = (path: string): string | null => (FILES.includes(`/public/${path}`) ? `./${path}` : null)
