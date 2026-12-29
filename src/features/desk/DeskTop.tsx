import { memo } from 'react';
import { tableLight } from '@/features/light/lighting';
import type { LightScene } from '@/stores/settings';
import { surfaceImage, type Surface } from './desk';
import { things, type Thing } from './things';

/** Width, and how far the middle lies from the edge, in percent of the window's width. */
const PLACE: Record<Thing['name'], { width: number; from: number }> = {
  lamp: { width: 21, from: 3.6 },
  candle: { width: 14, from: 5 },
  cup: { width: 17, from: 3.4 },
  pencil: { width: 0, from: 5.4 },
};

const GLOW = {
  lamp: 'radial-gradient(closest-side, rgb(255 214 150 / 0.75), rgb(255 190 110 / 0.3) 38%, transparent)',
  candle:
    'radial-gradient(closest-side, rgb(255 236 190 / 0.95), rgb(255 190 96 / 0.6) 7%, rgb(255 160 60 / 0.3) 24%, rgb(255 140 40 / 0.1) 55%, transparent)',
};

/** Sizes and places are in percent of the picture of the candle or cup under them. */
const FLAME = { width: '30%', left: '35%', bottom: '49%' };
const WISPS = [
  { width: '34%', left: '34%', bottom: '46%' },
  { width: '26%', left: '26%', bottom: '50%' },
  { width: '30%', left: '46%', bottom: '44%' },
];

function Flame({ late }: { late: number }) {
  // Started at different moments, so that two candles never move as one.
  const style = { '--late': `${late}s` } as React.CSSProperties;
  return (
    <span className="desk-flame absolute" style={{ ...FLAME, ...style }}>
      <span className="desk-shine absolute aspect-square w-[420%] rounded-full" />
      <img
        src="/desk/flame.webp"
        alt=""
        data-thing="flame"
        draggable={false}
        className="relative w-full max-w-none"
      />
    </span>
  );
}

function Steam() {
  return WISPS.map((place, i) => (
    <img
      key={place.left}
      src="/desk/steam.webp"
      alt=""
      data-thing="steam"
      draggable={false}
      className="desk-steam absolute max-w-none"
      style={{ ...place, '--late': `${i * -3.1}s` } as React.CSSProperties}
    />
  ));
}

function Lying({ name, side, y, flipX, flipY }: Thing) {
  const { width, from } = PLACE[name];
  const at = { [side]: `${from}%`, top: `${y}%` };
  const middle = `translate(${side === 'left' ? '-50%' : '50%'}, -50%)`;
  const glow = (
    <span
      className="absolute aspect-square w-[46%] rounded-full mix-blend-screen"
      style={{
        ...at,
        transform: middle,
        background: GLOW[name === 'candle' ? 'candle' : 'lamp'],
      }}
    />
  );
  return (
    <>
      {/* Light spills out from under a lampshade, but over a candle. */}
      {name === 'lamp' && glow}
      <img
        src={`/desk/${name}.webp`}
        alt=""
        data-thing={name}
        draggable={false}
        className="absolute max-w-none"
        style={{
          ...at,
          ...(width ? { width: `${width}%` } : { height: '52%' }),
          transform: `${middle} scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})`,
        }}
      />
      {name === 'candle' && glow}
      {(name === 'candle' || name === 'cup') && (
        <span
          className="absolute aspect-square"
          style={{ ...at, width: `${width}%`, transform: middle }}
        >
          {name === 'candle' ? <Flame late={side === 'left' ? 0 : -3.7} /> : <Steam />}
        </span>
      )}
    </>
  );
}

interface Props {
  surface: Surface;
  dark: boolean;
  /** Null when the light is off. */
  scene: LightScene | null;
  /** Whether anything lies on the table besides the book. */
  laid: boolean;
  /** Whether flames and steam move. */
  alive: boolean;
  onTap(): void;
}

/**
 * The table itself, behind everything in the reader. Only a flame and some steam move on it,
 * never the light that falls on the page.
 */
export const DeskTop = memo(function DeskTop({
  surface,
  dark,
  scene,
  laid,
  alive,
  onTap,
}: Props) {
  return (
    <div
      data-desk={surface}
      data-alive={alive}
      aria-hidden="true"
      onClick={onTap}
      className="absolute inset-0 isolate -z-10 overflow-hidden bg-cover bg-center"
      style={{ backgroundImage: `url(${surfaceImage(surface)})` }}
    >
      {scene && (
        <span
          className="absolute inset-0 mix-blend-multiply"
          style={{ background: tableLight(scene) }}
        />
      )}
      {laid &&
        things(scene).map((thing) => (
          <Lying key={`${thing.name}${thing.side}${thing.y}`} {...thing} />
        ))}
      {/* A dark page on a bright table would leave the brightest thing outside the book. */}
      {dark && (
        <span
          data-shade
          className="absolute inset-0"
          style={{ background: 'rgb(0 0 0 / 0.6)' }}
        />
      )}
    </div>
  );
});
