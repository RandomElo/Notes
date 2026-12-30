import { describe, expect, it } from 'vitest';
import { portTenuParUnAutreCompte } from './port-owner';

const table = [
  '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode',
  '   0: 0100007F:1F91 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1001        0 1 1',
  '   1: 0100007F:1F92 0100007F:1F91 01 00000000:00000000 00:00000000 00000000  1002        0 2 1',
].join('\n');
const lire = async (fichier: string) => (fichier === '/proc/net/tcp' ? table : '');

describe('propriétaire du port', () => {
  it('reconnaît une écoute d’un autre compte', async () => {
    expect(await portTenuParUnAutreCompte(8081, 1000, lire)).toBe(true);
    expect(await portTenuParUnAutreCompte(8081, 1001, lire)).toBe(false);
  });

  it('ne compte ni les connexions établies ni un port libre ou illisible', async () => {
    expect(await portTenuParUnAutreCompte(8082, 1000, lire)).toBe(false);
    expect(await portTenuParUnAutreCompte(9000, 1000, lire)).toBe(false);
    expect(await portTenuParUnAutreCompte(8081, 1000, () => Promise.reject(new Error('illisible')))).toBe(false);
  });
});
