import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en/commons.json';
import es from '../i18n/locales/es/commons.json';

describe('commons public warning copy', () => {
  it('locks the English and Spanish notices from the protocol issue', () => {
    expect(en['commons.publicWarning.body']).toBe(
      "Commons broadcasts are public. Anyone can read them, including people in other Nostr apps. They're hidden here when they expire or you cancel, but relays and other apps may keep a copy."
    );
    expect(en['commons.publicWarning.squadExtra']).toBe(
      "This also makes the squad's name and picture public."
    );
    expect(es['commons.publicWarning.body']).toBe(
      'Las transmisiones de Comunes son públicas. Cualquiera puede leerlas, incluso en otras apps de Nostr. Se ocultan aquí cuando vencen o las cancelas, pero los relays y otras apps pueden conservar una copia.'
    );
    expect(es['commons.publicWarning.squadExtra']).toBe(
      'Esto también hace públicos el nombre y la imagen del escuad.'
    );
  });
});
