import type { ReactNode } from "react"

// Drawn for this demo, after the flat shapes of old railway posters.
const scenes = {
  lisbon: (
    <>
      <path fill="#ffc9a3" d="M0 0h320v200H0z" />
      <circle cx="226" cy="62" r="30" fill="#fff0cf" />
      <path
        fill="#d98a72"
        d="M0 104c40-22 70-16 104-4s70 8 110-8 70-12 106 2v40H0z"
      />
      <path fill="#1d7f78" d="M0 120h320v80H0z" />
      <path
        stroke="#52a79b"
        strokeWidth="2"
        d="M196 134h46M238 144h58M182 152h30"
      />
      <path fill="#b8352a" d="M0 108h320v5H0zM98 48h6v82h-6zM244 48h6v82h-6z" />
      <path
        fill="none"
        stroke="#b8352a"
        strokeWidth="2.5"
        d="M0 84c40-2 74-14 101-34 40 72 106 72 146 0 20 18 44 30 73 33"
      />
      <path
        stroke="#b8352a"
        d="M120 75v34M138 91v18M156 101v8M192 101v8M210 91v18M228 75v34M80 64v45M60 74v35M40 80v29M20 83v26M266 65v44M286 76v33"
      />
      <path
        fill="#fff3e2"
        d="M0 150h34v50H0zM66 142h38v58H66zM138 154h30v46h-30z"
      />
      <path fill="#f4a9a0" d="M34 158h32v42H34zM168 162h34v38h-34z" />
      <path fill="#ffd45e" d="M104 160h34v40h-34z" />
      <path
        fill="#c9512f"
        d="M-4 150l21-15 21 15zM30 158l20-13 20 13zM62 142l23-16 23 16zM100 160l21-13 21 13zM134 154l19-13 19 13zM164 162l21-13 21 13z"
      />
      <path
        fill="#1f4b46"
        d="M10 160h7v11h-7zM22 160h7v11h-7zM43 167h7v11h-7zM76 152h7v12h-7zM89 152h7v12h-7zM117 170h7v11h-7zM149 164h7v11h-7zM181 171h7v11h-7z"
      />
      <path fill="#0e5347" d="M196 200c8-20 34-28 60-26 24 2 44-2 64-12v38z" />
      <rect x="226" y="158" width="62" height="30" rx="5" fill="#f7b916" />
      <path fill="#fff6e0" d="M226 166h62v4h-62z" />
      <path
        fill="#174d47"
        d="M232 171h10v9h-10zM246 171h10v9h-10zM260 171h10v9h-10zM274 171h9v9h-9zM222 154h70v4h-70z"
      />
      <path fill="#0a3a32" d="M234 188h12v5h-12zM268 188h12v5h-12z" />
    </>
  ),
  kyoto: (
    <>
      <path fill="#f9d6cf" d="M0 0h320v200H0z" />
      <circle cx="86" cy="64" r="26" fill="#e9604a" />
      <path
        fill="#7ea59a"
        d="M0 128c50-44 92-54 130-30s70-32 116-28 54 30 74 42v60H0z"
      />
      <path fill="#3f7669" d="M0 150c60-32 120-22 170-10s100-8 150-16v76H0z" />
      <path
        fill="#c8321f"
        d="M116 84h10l-4 116h-12zM204 84h-10l4 116h12zM106 104h108v10H106z"
      />
      <path
        fill="#c8321f"
        d="M90 76c50 10 90 10 140 0l-4 16c-44 8-88 8-132 0z"
      />
      <path
        fill="#40201c"
        d="M86 68c52 10 96 10 148 0l-2 9c-48 9-96 9-144 0z"
      />
      <path fill="#245c50" d="M0 176c80-16 240-16 320 0v24H0z" />
      <path fill="#f3e2c8" d="M146 200l10-32h8l10 32z" />
      <path
        fill="none"
        stroke="#5b2f2a"
        strokeWidth="6"
        d="M320 60c-32 2-50 16-66 2M320 40c-20 0-34-10-40-22"
      />
      <path
        fill="#f48fa0"
        d="M244 60a13 13 0 1 1 20-12 14 14 0 1 1 14 18 15 15 0 0 1-26 6 11 11 0 0 1-8-12zM268 16a14 14 0 0 1 26-8 14 14 0 0 1 24 12 14 14 0 0 1-22 14 15 15 0 0 1-28-18z"
      />
      <path
        fill="#ffc4c9"
        d="M262 54a7 7 0 1 1 10 9 7 7 0 0 1-10-9zM292 50a9 9 0 1 1 14 11 9 9 0 0 1-14-11zM288 14a7 7 0 1 1 11 9 7 7 0 0 1-11-9zM228 92h4v4h-4zM246 112h4v4h-4zM272 96h4v4h-4z"
      />
    </>
  ),
  porto: (
    <>
      <path fill="#bfe0e2" d="M0 0h320v200H0z" />
      <circle cx="52" cy="44" r="20" fill="#fff4cf" />
      <path fill="#e9a25f" d="M0 84h86v76H0zM236 76h84v84h-84z" />
      <path
        fill="#fff1dc"
        d="M8 96h22v60H8zM54 92h24v64H54zM246 90h22v66h-22zM292 86h22v70h-22z"
      />
      <path
        fill="#c04a31"
        d="M4 96l15-12 15 12zM28 106l14-11 14 11zM50 92l16-13 16 13zM242 90l15-12 15 12zM266 100l14-11 14 11zM288 86l15-12 15 12z"
      />
      <path
        fill="#2f5c67"
        d="M14 106h5v9h-5zM22 106h5v9h-5zM60 102h5v9h-5zM69 102h5v9h-5zM252 100h5v9h-5zM260 100h5v9h-5zM298 96h5v9h-5zM306 96h5v9h-5zM14 126h5v9h-5zM60 124h5v9h-5zM252 124h5v9h-5zM298 120h5v9h-5z"
      />
      <path fill="#22505c" d="M66 62h188v7H66zM78 126h164v5H78z" />
      <path
        fill="none"
        stroke="#22505c"
        strokeWidth="6"
        d="M82 148c22-106 134-106 156 0"
      />
      <path
        stroke="#22505c"
        strokeWidth="2"
        d="M104 68v36M124 68v14M196 68v14M216 68v36M118 90v36M140 76v50M160 72v54M180 76v50M202 90v36"
      />
      <path fill="#d99a2b" d="M0 148h320v52H0z" />
      <path
        stroke="#f1c869"
        strokeWidth="2.5"
        d="M20 164h54M214 160h70M30 182h40M232 186h62"
      />
      <path fill="#4b2a22" d="M108 172c34 12 70 12 104-2l-8 18h-84z" />
      <path fill="#fff3dd" d="M150 122h42c-4 16-4 30 0 44h-42z" />
      <path
        fill="#4b2a22"
        d="M146 116h3v60h-3zM124 165h12v9h-12zM200 164h9v8h-9z"
      />
    </>
  ),
  madeira: (
    <>
      <path fill="#8fd0e0" d="M0 0h320v200H0z" />
      <circle cx="250" cy="46" r="22" fill="#fff6d2" />
      <path
        fill="#4f8f8b"
        d="M0 130l52-62 30 30 44-66 50 70 34-32 46 50 64-36v116H0z"
      />
      <path
        fill="#f2fbf9"
        d="M0 128c22-12 40-10 58 0s40-14 66-4 40 10 62 0 46-10 64 2 44 4 70-4v34H0z"
      />
      <path
        fill="#1f6a55"
        d="M0 200v-34l40-28 34 24 46-58 42 52 30-20 56 42 72-32v54z"
      />
      <path
        fill="none"
        stroke="#ffd98a"
        strokeWidth="3.5"
        strokeDasharray="8 5"
        d="M70 200c8-20 34-18 36-36s18-22 14-50"
      />
      <path fill="#d8402c" d="M119 84h3v22h-3zM122 84l15 5-15 6z" />
      <path fill="#0e4a3b" d="M0 200c60-22 110-14 160-6s110-10 160-14v20z" />
    </>
  ),
} satisfies Record<string, ReactNode>

export type Place = keyof typeof scenes

export function Poster({ place }: Readonly<{ place: Place }>): ReactNode {
  return (
    <svg
      className="poster"
      viewBox="0 0 320 200"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {scenes[place]}
    </svg>
  )
}
