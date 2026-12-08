import { useId, type ReactElement } from "react";
import type { MapSide, MapZone } from "./workout/muscle-map.js";

// Una lámina con ambos ángulos. Vite incluye el archivo local en el paquete que se cachea offline.
const atlas = new URL("./assets/muscle-manikin.webp", import.meta.url).href;
type Region = { zone: MapZone; paths: string[] };

const front: Region[] = [
  { zone: "Pecho", paths: [
    "M423 206 C400 202 376 213 356 233 C343 245 339 266 343 281 C356 298 386 301 407 290 C420 283 427 272 427 255 C429 236 428 215 423 206Z",
  ] },
  { zone: "Core", paths: [
    "M427 289 C410 292 396 303 376 301 C363 300 354 293 346 297 C347 324 353 354 358 379 L351 422 C368 430 395 438 427 435Z",
  ] },
  { zone: "Hombros", paths: [
    "M360 209 C339 197 321 203 308 221 C295 234 292 253 293 273 C302 282 316 283 327 273 C332 252 341 230 360 209Z",
  ] },
  { zone: "Brazos", paths: [
    "M329 278 C312 278 300 270 290 277 C278 293 278 317 276 340 C281 355 290 371 300 369 C316 361 325 337 333 311Z",
    "M271 347 C257 359 248 380 242 401 C235 427 229 459 221 485 L242 501 C253 478 268 459 279 439 C290 421 303 396 304 375 C292 378 279 366 271 347Z",
  ] },
  { zone: "Piernas", paths: [
    "M333 555 C335 592 327 622 335 648 C340 666 349 684 368 688 C389 684 397 661 407 637 C419 607 426 582 428 558 C396 563 369 561 333 555Z",
    "M340 681 C333 709 325 735 322 762 C315 794 323 820 327 851 L329 910 C338 920 349 922 358 914 C362 890 368 858 374 832 C386 800 393 766 391 742 C389 720 384 701 374 688 C362 697 350 692 340 681Z",
  ] },
];

const rear: Region[] = [
  { zone: "Espalda", paths: [
    "M1095 150 C1084 153 1076 164 1063 175 C1043 186 1023 198 1013 214 C1005 227 1008 246 1005 263 C1000 286 1007 311 1014 333 C1024 355 1026 373 1021 397 L1020 414 C1044 411 1069 411 1095 416Z",
  ] },
  { zone: "Hombros", paths: [
    "M1023 203 C1006 195 990 200 976 213 C966 225 960 241 961 262 C977 267 988 258 1006 252 C1008 234 1015 216 1023 203Z",
  ] },
  { zone: "Brazos", paths: [
    "M1004 258 C986 262 977 268 962 270 C950 283 946 306 944 328 C947 345 953 366 965 368 C978 362 990 338 998 315 C1004 296 1007 278 1004 258Z",
    "M940 339 C927 360 921 377 913 401 C907 425 899 454 890 488 L910 501 C918 478 933 457 945 438 C957 417 966 396 969 374 C956 375 946 360 940 339Z",
  ] },
  { zone: "Piernas", paths: [
    "M1006 476 C1025 481 1063 481 1082 498 C1090 507 1088 524 1083 538 C1057 544 1029 544 1000 540 C999 518 1001 493 1006 476Z",
    "M997 557 C991 585 999 618 1004 643 C1012 669 1024 690 1040 704 C1060 685 1075 638 1084 606 L1093 558 C1058 562 1026 558 997 557Z",
    "M1011 698 C996 722 988 750 987 779 C985 809 996 841 1001 875 L1004 912 C1014 919 1023 918 1031 909 C1035 887 1042 863 1047 836 C1059 807 1061 777 1055 753 C1052 730 1046 714 1038 708Z",
  ] },
];

type Props = { side: MapSide; selected: MapZone; effective: (zone: MapZone) => number; onSelect: (zone: MapZone) => void };

function contours(region: Region, mirror: string): ReactElement[] {
  return region.paths.flatMap((d, index) => [
    <path key={index} d={d} />,
    <path key={`mirror-${index}`} d={d} transform={mirror} />,
  ]);
}

export function MuscleMapFigure({ side, selected, effective, onSelect }: Props): ReactElement {
  const id = useId();
  const back = side === "Atrás";
  const regions = back ? rear : front;
  const mirror = `translate(${back ? 2198 : 862} 0) scale(-1 1)`;
  const lit = regions.filter(({ zone }) => selected === zone || effective(zone) > 0);
  return <svg viewBox={back ? "853 18 493 984" : "185 18 493 984"} className="muscle-map-figure" aria-hidden="true">
    <defs>
      <filter id={`${id}-warm`} colorInterpolationFilters="sRGB"><feColorMatrix type="matrix"
        values="1.14 0 0 0 .24  0 .64 0 0 .035  0 0 .34 0 .025  0 0 0 1 0" /></filter>
      <filter id={`${id}-violet`} colorInterpolationFilters="sRGB"><feColorMatrix type="matrix"
        values=".91 0 0 0 .09  0 .79 0 0 .015  0 0 1.07 0 .11  0 0 0 1 0" /></filter>
      <filter id={`${id}-edge`} x="-12%" y="-12%" width="124%" height="124%" colorInterpolationFilters="sRGB">
        <feGaussianBlur stdDeviation="4" />
      </filter>
      {lit.map((region) => <mask key={region.zone} id={`${id}-mask-${region.zone}`} maskUnits="userSpaceOnUse" x="0" y="0" width="1536" height="1024">
        <g fill="white" filter={`url(#${id}-edge)`}>{contours(region, mirror)}</g>
      </mask>)}
    </defs>
    <image href={atlas} width="1536" height="1024" pointerEvents="none" />
    {lit.map(({ zone }) => <image key={zone} href={atlas} width="1536" height="1024" pointerEvents="none"
      opacity={selected === zone ? ".95" : ".75"} mask={`url(#${id}-mask-${zone})`}
      filter={`url(#${id}-${selected === zone ? "warm" : "violet"})`} />)}
    {regions.map((region) => <g key={region.zone} data-zone={region.zone} className="muscle-map-hit-area"
      onClick={() => onSelect(region.zone)}>{contours(region, mirror)}</g>)}
  </svg>;
}
