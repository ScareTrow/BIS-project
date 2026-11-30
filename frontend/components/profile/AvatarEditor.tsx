'use client';

import { FlipHorizontal2, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

/** Logical side of the square frame; the circle is inscribed in it. */
const FRAME = 320;
const OUTPUT = 512;
const MAX_ZOOM = 4;

export type AvatarTransform = { zoom: number; angle: number; flip: boolean; x: number; y: number };
type Size = { width: number; height: number };

const INITIAL: AvatarTransform = { zoom: 1, angle: 0, flip: false, x: 0, y: 0 };

function trig(angle: number) {
  const radians = angle * Math.PI / 180;
  return { cos: Math.cos(radians), sin: Math.sin(radians) };
}

/** Smallest scale at which the rotated image still covers the whole square frame. */
export function coverScale(image: Size, angle: number) {
  const { cos, sin } = trig(angle);
  return FRAME * (Math.abs(cos) + Math.abs(sin)) / Math.min(image.width, image.height);
}

/** Keeps the frame inside the image: no empty corners after panning, zooming or rotating. */
export function clampOffset(image: Size, t: AvatarTransform): AvatarTransform {
  const scale = coverScale(image, t.angle) * t.zoom;
  const { cos, sin } = trig(t.angle);
  const half = FRAME * (Math.abs(cos) + Math.abs(sin)) / (2 * scale);
  // Frame centre in image coordinates (rotate the screen offset back by -angle).
  const px = -t.x, py = -t.y;
  let qx = (px * cos + py * sin) / scale;
  let qy = (-px * sin + py * cos) / scale;
  const limitX = Math.max(0, image.width / 2 - half);
  const limitY = Math.max(0, image.height / 2 - half);
  qx = Math.min(limitX, Math.max(-limitX, qx));
  qy = Math.min(limitY, Math.max(-limitY, qy));
  return { ...t, x: -(qx * cos - qy * sin) * scale, y: -(qx * sin + qy * cos) * scale };
}

export function drawAvatar(context: CanvasRenderingContext2D, image: CanvasImageSource & Size, t: AvatarTransform, side: number) {
  const ratio = side / FRAME;
  const scale = coverScale(image, t.angle) * t.zoom * ratio;
  context.save();
  context.fillStyle = '#fff';
  context.fillRect(0, 0, side, side);
  context.translate(side / 2 + t.x * ratio, side / 2 + t.y * ratio);
  context.rotate(t.angle * Math.PI / 180);
  context.scale(t.flip ? -scale : scale, scale);
  context.drawImage(image, -image.width / 2, -image.height / 2);
  context.restore();
}

/** Crop, zoom, rotate and mirror a photo inside a round frame; returns a square JPEG. */
export default function AvatarEditor({ file, onCancel, onDone }: {
  file: File;
  onCancel: () => void;
  onDone: (avatar: File) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [t, setT] = useState<AvatarTransform>(INITIAL);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const element = new Image();
    element.onload = () => setImage(element);
    element.onerror = () => setFailed(true);
    element.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const update = useCallback((change: (current: AvatarTransform) => AvatarTransform) => {
    setT(current => image ? clampOffset(image, change(current)) : change(current));
  }, [image]);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (context && image) drawAvatar(context, image, t, canvas.current!.width);
  }, [image, t]);

  function pointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }
  function pointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const last = drag.current;
    if (!last || last.id !== event.pointerId) return;
    const ratio = FRAME / event.currentTarget.clientWidth;
    const dx = (event.clientX - last.x) * ratio, dy = (event.clientY - last.y) * ratio;
    drag.current = { ...last, x: event.clientX, y: event.clientY };
    update(current => ({ ...current, x: current.x + dx, y: current.y + dy }));
  }
  function pointerUp() { drag.current = null; }

  const setZoom = (zoom: number) => update(current => ({ ...current, zoom: Math.min(MAX_ZOOM, Math.max(1, zoom)) }));

  async function save() {
    if (!image) return;
    setBusy(true);
    const output = document.createElement('canvas');
    output.width = output.height = OUTPUT;
    drawAvatar(output.getContext('2d')!, image, t, OUTPUT);
    output.toBlob(blob => {
      setBusy(false);
      if (blob) onDone(new File([blob], 'avatar.jpg', { type: 'image/jpeg' }));
      else setFailed(true);
    }, 'image/jpeg', 0.9);
  }

  return <Modal title="Настройка аватара" onClose={onCancel} closeDisabled={busy}>
    {failed
      ? <p role="alert" className="text-sm text-danger-dark">Не удалось открыть изображение. Выберите другой файл (JPEG или PNG).</p>
      : <>
        <div className="relative mx-auto aspect-square w-full max-w-[320px] select-none overflow-hidden rounded-md bg-gray-100">
          <canvas ref={canvas} width={FRAME * 2} height={FRAME * 2} aria-label="Перетащите фото, чтобы выбрать нужную часть"
            className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
            onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}
            onWheel={event => setZoom(t.zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1))} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgba(0,0,0,0.5)] ring-2 ring-white/80" />
        </div>
        <p className="text-center text-xs text-gray-600">Перетащите фото, чтобы нужная часть попала в круг</p>

        <div className="space-y-3">
          <label className="flex items-center gap-3 text-sm text-gray-700">
            <ZoomOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">Масштаб</span>
            <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={t.zoom} className="w-full accent-primary"
              onChange={event => setZoom(Number(event.target.value))} />
            <ZoomIn className="h-4 w-4 shrink-0" aria-hidden="true" />
          </label>
          <label className="flex items-center gap-3 text-sm text-gray-700">
            <span className="w-16 shrink-0">Угол</span>
            <input type="range" min={-180} max={180} step={1} value={t.angle} className="w-full accent-primary"
              onChange={event => update(current => ({ ...current, angle: Number(event.target.value) }))} />
            <span className="w-12 shrink-0 text-right tabular-nums">{Math.round(t.angle)}°</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={!image}
              onClick={() => update(current => ({ ...current, angle: ((Math.round(current.angle / 90) * 90 + 90 + 180) % 360 + 360) % 360 - 180 }))}>
              <RotateCw className="h-4 w-4" aria-hidden="true" />Повернуть на 90°
            </Button>
            <Button size="sm" variant="secondary" disabled={!image} aria-pressed={t.flip}
              onClick={() => update(current => ({ ...current, flip: !current.flip }))}>
              <FlipHorizontal2 className="h-4 w-4" aria-hidden="true" />Отразить
            </Button>
          </div>
        </div>
      </>}
    <div className="flex justify-end gap-2 border-t pt-4">
      <Button variant="ghost" disabled={busy} onClick={onCancel}>Отмена</Button>
      <Button busy={busy} disabled={!image || failed} onClick={save}>Готово</Button>
    </div>
  </Modal>;
}
