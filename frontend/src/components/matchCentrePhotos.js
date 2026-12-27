const matchCentrePhotos = [
  {
    file: '/match-centre/match-in-daylight.jpg',
    position: '50% 75%',
    mobilePosition: '53% center',
    source: 'https://unsplash.com/photos/wB2_lYjauVI',
    credit: 'Photo by Srinivas Silwer on Unsplash'
  },
  {
    file: '/match-centre/floodlit-cricket-ground.jpg',
    position: '50% 67%',
    mobilePosition: '53% center',
    source: 'https://unsplash.com/photos/bY4cqxp7vos',
    credit: 'Photo by Aksh Yadav on Unsplash'
  },
  {
    file: '/match-centre/stadium-under-clouds.jpg',
    position: '50% 85%',
    mobilePosition: '49% center',
    source: 'https://unsplash.com/photos/zcLsFdzR5MI',
    credit: 'Photo by Khurshid Dustmurodov on Unsplash'
  },
  {
    file: '/match-centre/celebration-at-the-crease.jpg',
    position: '50% 93%',
    mobilePosition: '78% 100%',
    source: 'https://unsplash.com/photos/DvreeyPXQww',
    credit: 'Photo by Mudassir Ali on Unsplash'
  }
]

const dayLength = 86_400_000
const firstPreviewDay = Date.UTC(2026, 11, 26)

export function matchCentrePhoto(date) {
  const localDay = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  const daysFromPreview = (localDay - firstPreviewDay) / dayLength
  let photoIndex = 0

  // A seeded daily step keeps reloads stable and prevents consecutive repeats.
  for (let day = 1; day <= Math.abs(daysFromPreview); day++) {
    const mixedDay = Math.imul(day ^ (day >>> 16), 0x45d9f3b)
    const step = 1 + ((mixedDay >>> 16) % (matchCentrePhotos.length - 1))
    photoIndex = (photoIndex + step) % matchCentrePhotos.length
  }
  return matchCentrePhotos[photoIndex]
}
