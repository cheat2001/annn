import { memo, useEffect, useState } from 'react';
import { burnt, useDeep } from '@/features/focus/deep';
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

/** In percent of the picture's width: how far a new candle rises, and what is left of it. */
const TALL = 54;
const STUB = 3;
/** The wax is this wide in its picture, and its top is drawn with a little room around it. */
const WAX = { width: `${100 / 4.2}%`, left: `${50 - 50 / 4.2}%` };
const TOP = {
  width: `${120 / 4.2}%`,
  left: `${50 - 60 / 4.2}%`,
  top: `${50 - 60 / 4.2}%`,
};
const SIDE = [
  'linear-gradient(rgb(255 214 140 / 0.75), rgb(255 180 90 / 0.15) 45%, transparent)',
  'linear-gradient(90deg, rgb(116 78 40), rgb(196 152 92) 28%, rgb(214 174 112) 52%, rgb(168 122 68) 80%, rgb(98 64 32))',
].join();

/** Tells the time by growing shorter, too slowly to be seen, so that no clock is needed. */
function TallCandle({ late }: { late: number }) {
  const candle = useDeep((state) => state.candle);
  const out = useDeep((state) => state.out);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!candle || out) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [candle, out]);
  if (!candle) return null;
  const gone = out ? 1 : burnt(candle, now);
  const height = STUB + (TALL - STUB) * (1 - gone);
  return (
    <>
      <span
        data-wax={height.toFixed(1)}
        className="absolute rounded-full"
        style={{
          ...WAX,
          bottom: `${50 - 50 / 4.2}%`,
          height: `${100 / 4.2 + height}%`,
          background: SIDE,
        }}
      />
      <span className="absolute inset-0" style={{ transform: `translateY(${-height}%)` }}>
        <img
          src="/desk/wax.webp"
          alt=""
          draggable={false}
          className={`absolute max-w-none ${out ? 'brightness-75 saturate-50 sepia' : ''}`}
          style={TOP}
        />
        {out ? (
          <Smoke />
        ) : (
          <>
            <span
              className="absolute -inset-[115%] rounded-full mix-blend-screen"
              style={{ background: GLOW.candle }}
            />
            <Flame late={late} />
          </>
        )}
      </span>
    </>
  );
}

function Smoke() {
  return WISPS.map((place, i) => (
    <img
      key={place.left}
      src="/desk/steam.webp"
      alt=""
      data-thing="smoke"
      draggable={false}
      className="desk-smoke absolute max-w-none"
      style={{ ...place, '--late': `${i * 0.9}s` } as React.CSSProperties}
    />
  ));
}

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

function Lying({ name, side, y, flipX, flipY, timed }: Thing & { timed: boolean }) {
  const { width, from } = PLACE[name];
  const at = { [side]: `${from}%`, top: `${y}%` };
  const middle = `translate(${side === 'left' ? '-50%' : '50%'}, -50%)`;
  const late = side === 'left' ? 0 : -3.7;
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
      {name === 'candle' && !timed && glow}
      {(name === 'candle' || name === 'cup') && (
        <span
          className="absolute aspect-square"
          style={{ ...at, width: `${width}%`, transform: middle }}
        >
          {name === 'cup' ? (
            <Steam />
          ) : timed ? (
            <TallCandle late={late} />
          ) : (
            <Flame late={late} />
          )}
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
  /** In Deep Focus, a candle burns down to tell the time. */
  timed: boolean;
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
  timed,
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
        things(scene, timed).map((thing) => (
          <Lying key={`${thing.name}${thing.side}${thing.y}`} {...thing} timed={timed} />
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
