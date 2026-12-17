export interface OptimizedAsset {
  avif: string;
  webp: string;
  width: number;
  height: number;
  blurDataURL: string;
}

export const LANDING_ASSETS = {
  heroDesktop: {
    avif: '/assets/optimized/hero_pink_clean.avif',
    webp: '/assets/optimized/hero_pink_clean.webp',
    width: 1308,
    height: 548,
    blurDataURL:
      'data:image/webp;base64,UklGRoIAAABXRUJQVlA4IHYAAABQBACdASoUAAgAPu1iqU2ppaOiMAgBMB2JbACdMoRwACodsPZlUXZkOytAAP6/xQkK2JIzRFkq5kRKxKbl/Y0eNhXCZC9XnjrO96N97VPHubBhD7k7aDzrJFylS/pYvSTe0Y2rcavNgU27bl+hp5fNn12uAAAA',
  },
  heroMobile: {
    avif: '/assets/optimized/image_de5c5bc1.avif',
    webp: '/assets/optimized/image_de5c5bc1.webp',
    width: 900,
    height: 1272,
    blurDataURL:
      'data:image/webp;base64,UklGRsIAAABXRUJQVlA4ILYAAADQBQCdASoUABwAPu1sq08ppiOiMBgIATAdiWkAA+VzMR6b8J/Odvd67GNOKs6+F0u88cNMk6AAAP7pNoR3p281A22VFSGmvkkxb5zE4tGVu+zll8+YzQB7Kj0N1mDMGflzmpZyCz5Gk/Tk02SpulNHqXgpPJkH2/+DuypM+AS+2SEmkwA1XmdHawnsrjF4JAnOrXTTg1PoRDTJIWA8CCvdFt3g9Wq4/4qDygImXfeYoUZj4AAAAA==',
  },
  videoThumb: {
    avif: '/assets/optimized/video_thumb.avif',
    webp: '/assets/optimized/video_thumb.webp',
    width: 78,
    height: 55,
    blurDataURL:
      'data:image/webp;base64,UklGRpgAAABXRUJQVlA4IIwAAABQBACdASoUAA4APu1iqU2ppaOiMAgBMB2JZQCdAYyKm/FmIOkxbgxlWw/AAP3i8WHYGDdtkM4GuWOFWLH1I3zoVSjWd5r72ssY4kz27McYIA6w/Y0uN6aOyTexPUquaQM/+MsXdK4a+u8SOMBNt6iP0TRlm990wHg0rnzb2lKervcba07vIGX0uYawAA==',
  },
  cardBroadcast: {
    avif: '/assets/optimized/image_f2e27023.avif',
    webp: '/assets/optimized/image_f2e27023.webp',
    width: 760,
    height: 340,
    blurDataURL:
      'data:image/webp;base64,UklGRlIAAABXRUJQVlA4IEYAAAAQAwCdASoUAAkAPu1iqU2ppaQiMAgBMB2JY2fkRgATmgAA/u8PNMxrmoY/WJ/dQ7cMS5T+h6Acm7DGhNlU01Au1HD2cAAA',
  },
  cardTurfs: {
    avif: '/assets/optimized/image_6565ea25.avif',
    webp: '/assets/optimized/image_6565ea25.webp',
    width: 760,
    height: 446,
    blurDataURL:
      'data:image/webp;base64,UklGRmgAAABXRUJQVlA4IFwAAAAQBACdASoUAAwAPu1iqU2ppaOiMAgBMB2JYwCdACHqVH26HLokRu+fgAD+6/AYdq2FcxMTLCttqVFAJEpCOKv9Fe3dZomjfTRhbE72TvRnf4mg5dOlVgEcGjAAAA==',
  },
  cardCommentator: {
    avif: '/assets/optimized/image_d478b0c9.avif',
    webp: '/assets/optimized/image_d478b0c9.webp',
    width: 760,
    height: 451,
    blurDataURL:
      'data:image/webp;base64,UklGRlQAAABXRUJQVlA4IEgAAABwAwCdASoUAAwAPu1iqU2ppaQiMAgBMB2JY2DrTsyTeo9I8AAA/u8KDp3VYZOx1ALfD6QvYCM9CbsGsX15vcJxKRAVo80oAAA=',
  },
  cardArena: {
    avif: '/assets/optimized/image_3bbee0bd.avif',
    webp: '/assets/optimized/image_3bbee0bd.webp',
    width: 760,
    height: 339,
    blurDataURL:
      'data:image/webp;base64,UklGRoAAAABXRUJQVlA4IHQAAADQAwCdASoUAAkAPu1iqU2ppaOiMAgBMB2JaACdACHuyh60XCiZQAAA/DgcUylphix9fB7IbgqiUgSi+Ywy3uifqUVIHhJoG9DtlEZ8QK7gPBrgQ9T2P47gsOv/BoE+eCXzfPAbFaf5/1+PIpJp3AQ8Z2XwAA==',
  },
  stadium: {
    avif: '/assets/optimized/stadium_upright.avif',
    webp: '/assets/optimized/stadium_upright.webp',
    width: 1200,
    height: 675,
    blurDataURL:
      'data:image/webp;base64,UklGRmYAAABXRUJQVlA4IFoAAACwAwCdASoUAAsAPu1iqk2ppaQiMAgBMB2JQBadAr9B9ZxYuZaeAAD+qbADVcQwfxVoH0wtOujb8pqeLTE/dHrI4DiJhZoqtMNSVpX6aigHB54rqGeSoOSAAAA=',
  },
  batting: {
    avif: '/assets/optimized/batting_clean.avif',
    webp: '/assets/optimized/batting_clean.webp',
    width: 760,
    height: 385,
    blurDataURL:
      'data:image/webp;base64,UklGRoAAAABXRUJQVlA4IHQAAADwAwCdASoUAAoAPu1iqk2ppaQiMAgBMB2JQBOmUABwVRnlNKSGqKQAAP7lpnkbVeFe4kJQEBW5IG3QA7EHeSIYlRQ97oGCVU0Li6n8iYV/+AEXkToFjaCIN2djN+dbGpJat5eWaGom5IC26TJflLmeMWAgAA==',
  },
  champions: {
    avif: '/assets/optimized/champions_upright.avif',
    webp: '/assets/optimized/champions_upright.webp',
    width: 760,
    height: 428,
    blurDataURL:
      'data:image/webp;base64,UklGRpQAAABXRUJQVlA4IIgAAAAQBACdASoUAAsAPu1iqU2ppaOiMAgBMB2JaACdINiDFRyt5IC/hC+BoAD+QS8oJ+05mMQlYzPSdyNf7aQ7iDFiYjW8e9DxFyHzGUTEm5p3ekBUG5cd8ZbJJOVf7wBRItoP/qwPdC+SSCToHK/LG8wSAmhV74iW90VJgjEtfUZU8OH7ywdQAAAA',
  },
  training: {
    avif: '/assets/optimized/ronaldo_upright.avif',
    webp: '/assets/optimized/ronaldo_upright.webp',
    width: 760,
    height: 428,
    blurDataURL:
      'data:image/webp;base64,UklGRnwAAABXRUJQVlA4IHAAAAAQBACdASoUAAsAPu1iqU2ppaOiMAgBMB2JZACdABxAQdUPw3s+bPJgAAD8gep/aFugGEZ22ihLqgQNjIt0UjJc6pBC/Ofce/mEPtcGyAyK2dAu3SDBWWx7EPHmnan6lMntiUdUJ+B4Nt/xCDXAgRAA',
  },
} as const satisfies Record<string, OptimizedAsset>;

export type LandingAssetKey = keyof typeof LANDING_ASSETS;
