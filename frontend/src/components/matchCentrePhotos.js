const matchCentrePhotos = [
  {
    name: 'match-in-daylight',
    position: '50% 75%',
    mobilePosition: '53% center',
    source: 'https://unsplash.com/photos/wB2_lYjauVI',
    credit: 'Photo by Srinivas Silwer on Unsplash'
  },
  {
    name: 'floodlit-cricket-ground',
    position: '50% 67%',
    mobilePosition: '53% center',
    source: 'https://unsplash.com/photos/bY4cqxp7vos',
    credit: 'Photo by Aksh Yadav on Unsplash'
  },
  {
    name: 'stadium-under-clouds',
    position: '50% 85%',
    mobilePosition: '49% center',
    source: 'https://unsplash.com/photos/zcLsFdzR5MI',
    credit: 'Photo by Khurshid Dustmurodov on Unsplash'
  },
  {
    name: 'celebration-at-the-crease',
    position: '50% 93%',
    mobilePosition: '78% 100%',
    source: 'https://unsplash.com/photos/DvreeyPXQww',
    credit: 'Photo by Mudassir Ali on Unsplash'
  }
].map(photo => ({
  ...photo,
  mobile: `/match-centre/${photo.name}-mobile.webp`,
  wide: `/match-centre/${photo.name}-wide.webp`
}))

const dayLength = 86_400_000
const firstPreviewDay = Date.UTC(2026, 11, 26)
// Use the same day on the server and in the browser so the photo matches its preload.
const indiaOffset = 330 * 60_000
export const mobilePhotoMedia = '(max-width: 51rem)'

export function timeUntilNextPhoto(date) {
  return dayLength - (date.getTime() + indiaOffset) % dayLength
}

export function matchCentrePhoto(date) {
  const daysFromPreview = Math.floor((date.getTime() + indiaOffset - firstPreviewDay) / dayLength)
  let photoIndex = 0

  // A seeded daily step keeps reloads stable and prevents consecutive repeats.
  for (let day = 1; day <= Math.abs(daysFromPreview); day++) {
    const mixedDay = Math.imul(day ^ (day >>> 16), 0x45d9f3b)
    const step = 1 + ((mixedDay >>> 16) % (matchCentrePhotos.length - 1))
    photoIndex = (photoIndex + step) % matchCentrePhotos.length
  }
  return matchCentrePhotos[photoIndex]
}
