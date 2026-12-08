import type { ReactElement } from "react";
import type { MapSide, MapZone } from "./workout/muscle-map.js";

type Region = { zone: MapZone; paths: string[]; mirrored?: boolean };
const chest: Region = { zone: "Pecho", mirrored: true, paths: [
  "M106 81 Q91 70 78 76 Q68 80 61 94 Q64 110 84 115 Q98 117 106 107Z",
] };
const core: Region = { zone: "Core", paths: [
  "M110 116 Q101 120 90 117 Q85 125 85 139 L92 171 Q99 188 110 195 Q121 188 128 171 L135 139 Q135 125 130 117 Q119 120 110 116Z",
  "M83 119 Q77 117 68 108 Q71 137 79 154 L93 172 Q87 151 82 135Z",
  "M137 119 Q143 117 152 108 Q149 137 141 154 L127 172 Q133 151 138 135Z",
] };
const back: Region = { zone: "Espalda", mirrored: true, paths: [
  "M107 64 Q100 80 83 84 Q76 85 73 80 L70 85 Q81 103 92 111 L107 125Z",
  "M106 126 Q93 115 84 107 Q76 101 70 98 Q68 107 70 119 Q75 138 93 152 L106 173Z",
  "M106 172 Q100 162 88 153 Q82 153 79 163 L79 176 Q94 175 106 187Z",
] };
const shoulders: Region = { zone: "Hombros", mirrored: true, paths: [
  "M72 77 Q55 73 46 91 Q43 101 46 118 Q61 113 67 102 Q70 91 76 82Z",
] };
const arms: Region = { zone: "Brazos", mirrored: true, paths: [
  "M63 106 Q66 120 57 137 Q52 148 45 160 Q39 157 35 153 Q36 136 43 119 Q52 114 63 106Z",
  "M43 162 Q42 174 32 190 L25 202 L19 199 Q20 181 25 165 Q29 155 34 154Z",
] };
const frontLegs: Region = { zone: "Piernas", mirrored: true, paths: [
  "M103 198 Q95 184 81 182 Q65 186 63 211 Q62 241 72 270 Q81 281 93 268 Q94 251 99 234 Q105 215 103 198Z",
  "M73 280 Q81 275 91 277 Q96 291 91 313 Q88 332 82 351 L73 351 Q68 329 68 307 Q65 287 73 280Z",
] };
const rearLegs: Region = { zone: "Piernas", mirrored: true, paths: [
  "M106 192 Q99 178 84 179 Q68 182 64 200 Q61 216 70 228 Q82 235 95 225 Q105 216 106 192Z",
  "M71 232 Q84 239 96 227 Q99 249 92 274 Q80 281 71 266 Q65 250 71 232Z",
  "M72 281 Q81 275 92 281 Q97 302 90 321 Q84 338 82 352 L72 352 Q69 328 68 310 Q63 292 72 281Z",
] };
const figureLeft = "M110 57 L101 55 Q97 65 89 68 Q76 72 62 72 Q47 74 42 92 L37 121 Q32 139 29 153 Q23 171 18 195 Q15 200 11 205 Q7 215 10 225 Q13 232 18 231 L20 220 Q20 213 23 213 L24 223 Q30 228 33 217 L33 204 Q47 177 49 165 Q57 152 64 140 Q69 148 68 160 L59 186 Q53 216 62 252 L66 274 Q62 293 64 311 L70 353 Q69 362 64 366 Q56 372 58 380 Q61 386 77 384 Q93 385 94 377 Q93 365 90 353 Q93 337 97 321 Q102 301 97 277 Q102 247 107 228 Q110 215 110 204Z";

type Props = { side: MapSide; selected: MapZone; effective: (zone: MapZone) => number; onSelect: (zone: MapZone) => void };

/** Ilustración vectorial original. Los botones externos duplican todos los destinos del dibujo. */
export function MuscleMapFigure({ side, selected, effective, onSelect }: Props): ReactElement {
  const rear = side === "Atrás";
  const regions = rear ? [back, shoulders, arms, rearLegs] : [chest, core, shoulders, arms, frontLegs];
  return <svg viewBox="0 0 220 390" className="muscle-map-figure" aria-hidden="true">
    <defs><linearGradient id="forma-muscle-silhouette" x1="0" y1="0" x2="0" y2="1">
      <stop stopColor="#41384f" /><stop offset="1" stopColor="#29233a" />
    </linearGradient></defs>
    <ellipse cx="110" cy="375" rx="73" ry="10" fill="#0c0913" opacity=".45" />
    <g className="muscle-map-outline">
      <path d={figureLeft} /><path d={figureLeft} transform="translate(220 0) scale(-1 1)" />
      <ellipse cx="110" cy="34" rx="22" ry="28" />
    </g>
    <path d={rear ? "M97 53 Q110 48 123 53 M110 56 L110 67 M109 188 L109 222" : "M100 53 Q110 58 120 53 M110 67 L110 79 M90 151 L130 151 M93 164 L127 164"} className="muscle-map-lines" />
    {regions.map(({ zone, paths, mirrored }) => <g key={zone} data-zone={zone}
      className={`muscle-map-region${selected === zone ? " is-selected" : effective(zone) > 0 ? " has-series" : ""}`}
      onClick={() => onSelect(zone)}>
      {paths.map((path, index) => <path key={index} d={path} />)}
      {mirrored && paths.map((path, index) => <path key={`ref-${index}`} d={path} transform="translate(220 0) scale(-1 1)" />)}
    </g>)}
    {!rear && <path className="muscle-map-lines is-over" d="M110 116 L110 187 M90 133 L130 133 M88 146 L132 146 M91 158 L129 158 M98 172 L122 172" />}
  </svg>;
}
