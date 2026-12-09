import { renderSVG } from 'uqr';
import { pactoIdUri } from './pacto-id';

export type QrRenderer = (data: string) => string;

function defaultRender(data: string): string {
  return renderSVG(data, {
    whiteColor: '#ffffff',
    blackColor: '#000000',
    pixelSize: 8,
  });
}

/** SVG of `nostr:<npub>`. Black modules on a white tile so it scans in every theme. */
export function pactoIdQrSvg(npub: string, render: QrRenderer = defaultRender): string {
  return render(pactoIdUri(npub));
}
