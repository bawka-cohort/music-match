import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { vi } from 'vitest';
import { publicConfig } from '../environments/public-config';
describe('App', () => {
  beforeEach(async () => { localStorage.clear();
    publicConfig.supabaseUrl = 'https://test.supabase.co'; await TestBed.configureTestingModule({ imports: [App] }).compileComponents(); });
  afterEach(() => vi.unstubAllGlobals());
  it('caps the list at nine unique songs, removes songs, and restores it after refresh', () => {
    const app = TestBed.createComponent(App).componentInstance;
    const songs = Array.from({ length: 10 }, (_, i) => ({
      id: String(i), name: 'Song ' + i, artists: 'Artist', image: null, url: 'https://open.spotify.com/track/' + i, detail: 'Album'
    }));
    app.addSong(songs[0]);
    app.addSong(songs[0]);
    expect(app.selectedSongs().length).toBe(1);
    songs.slice(1).forEach(song => app.addSong(song));
    expect(app.selectedSongs().length).toBe(9);
    expect(app.isSelected('9')).toBe(false);
    app.removeSong('0');
    app.addSong(songs[9]);
    const restored = TestBed.createComponent(App).componentInstance;
    expect(restored.selectedSongs().length).toBe(9);
    expect(restored.isSelected('0')).toBe(false);
    expect(restored.isSelected('9')).toBe(true);
  });
  it('shows nine profile slots and fills a slot when a song is added', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelectorAll('.song-slot').length).toBe(9);
    expect(page.querySelectorAll('.empty-slot').length).toBe(9);
    const list = page.querySelector('.my-list')!;
    const catalog = page.querySelector('.catalog')!;
    expect(list.compareDocumentPosition(catalog) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fixture.componentInstance.addSong({
      id: 'one', name: 'My song', artists: 'Artist', image: null, url: 'https://open.spotify.com/track/one', detail: ''
    });
    await fixture.whenStable();
    expect(page.querySelectorAll('.song-slot').length).toBe(9);
    expect(page.querySelectorAll('.empty-slot').length).toBe(8);
    expect(page.querySelector('.song-slot.filled')?.textContent).toContain('My song');
    (page.querySelector('.slot-remove') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(page.querySelectorAll('.empty-slot').length).toBe(9);
  });
  it('saves and restores profile details and limits existing lists to nine songs', () => {
    const songs = Array.from({ length: 10 }, (_, i) => ({ id: String(i), name: 'Song', artists: 'Artist', image: null, url: 'https://open.spotify.com/track/' + i, detail: '' }));
    localStorage.setItem('music-match:songs', JSON.stringify(songs));
    const app = TestBed.createComponent(App).componentInstance;
    expect(app.selectedSongs().length).toBe(9);
    app.profile = { name: 'Alex', bio: 'Indie on repeat' };
    app.saveProfile();
    const restored = TestBed.createComponent(App).componentInstance;
    expect(restored.profile).toEqual({ name: 'Alex', bio: 'Indie on repeat' });
  });
  it('limits typed and restored bios to thirty words', () => {
    const longBio = Array(35).fill('a').join(' ');
    localStorage.setItem('music-match:profile', JSON.stringify({ name: 'Alex', bio: longBio }));
    const app = TestBed.createComponent(App).componentInstance;
    expect(app.bioWordCount).toBe(30);
    const input = document.createElement('textarea');
    input.value = longBio;
    app.updateBio({ target: input } as unknown as Event);
    expect(app.bioWordCount).toBe(30);
    expect(input.value).toBe(app.profile.bio);
    expect(JSON.parse(localStorage.getItem('music-match:profile')!).bio).toBe(app.profile.bio);
  });
  it('ignores corrupt browser storage', () => {
    localStorage.setItem('music-match:songs', '{broken');
    expect(TestBed.createComponent(App).componentInstance.selectedSongs()).toEqual([]);
  });
  it('shows the initial search form', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('#music-search').placeholder).toContain('Search songs');
    expect(fixture.nativeElement.textContent).toContain('Search to find songs and albums.');
  });
  it('renders results and filters albums', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      tracks: [{
        id: 'song', name: 'Test Song', artists: 'Artist', url: 'https://open.spotify.com/track/song', image: null, detail: 'Test Album'
      }],
      albums: [{
        id: 'album', name: 'Test Album', artists: 'Artist', url: 'https://open.spotify.com/album/album', image: null, detail: '2026 · 10 tracks'
      }]
    })));
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.query = 'test';
    await fixture.componentInstance.search();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('.song').length).toBe(1);
    fixture.componentInstance.filter.set('albums');
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('.song').length).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('.album').length).toBe(1);
  });
  it('shows server configuration errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'Spotify is not configured.' }, { status: 503 })));
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.query = 'test';
    await fixture.componentInstance.search();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('Spotify is not configured.');
  });
  it('explains how to recover when the function returns HTML instead of API JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<!doctype html><html></html>', { headers: { 'Content-Type': 'text/html' } })));
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.query = 'test';
    await fixture.componentInstance.search();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('spotify-search Edge Function');
    expect(fixture.componentInstance.results()).toBeNull();
    expect(fixture.componentInstance.loading()).toBe(false);
  });
});
