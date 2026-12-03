import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

interface Item {
  id: string;
  name: string;
  artists: string;
  image: string | null;
  url: string;
  detail: string;
}

interface Results {
  tracks: Item[];
  albums: Item[];
}

interface Profile {
  name: string;
  bio: string;
}

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css'
})

export class App {
  query = '';
  readonly songSlots = Array.from({ length: 9 }, (_, index) => index);
  readonly maxBioWords = 30;
  profile: Profile = this.restoreProfile();
  readonly profileStatus = signal('Saved in this browser');

  get bioWordCount(): number {
    return this.profile.bio.match(/\S+/g)?.length || 0;
  }

  updateBio(event: Event) {
    const input = event.target as HTMLTextAreaElement;
    this.profile.bio = this.limitBio(input.value);
    input.value = this.profile.bio;
    this.saveProfile();
  }

  private limitBio(value: string): string {
    const text = value.slice(0, 160);
    const words = [...text.matchAll(/\S+/g)];

    if (words.length <= this.maxBioWords) {
      return text;
    }

    const lastWord = words[this.maxBioWords - 1];
    return text.slice(0, lastWord.index! + lastWord[0].length);
  }
  readonly results = signal<Results | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly searchedQuery = signal('');
  readonly filter = signal<'all' | 'tracks' | 'albums'>('all');
  private request?: AbortController;
  readonly selectedSongs = signal<Item[]>(this.restoreSongs());
  readonly listMessage = signal('');

  private restoreSongs(): Item[] {
    try {
      const data: unknown = JSON.parse(localStorage.getItem('music-match:songs') || '[]');
      if (!Array.isArray(data))
        return [];
      const seen = new Set<string>();
      return data.filter((item): item is Item => {
        if (!item || typeof item !== 'object')
          return false;
        const valid = ['id', 'name', 'artists', 'url', 'detail'].every(key => typeof item[key] === 'string')
          && (item.image === null || typeof item.image === 'string') && !seen.has(item.id);
        if (valid)
          seen.add(item.id);
        return valid;
      }).slice(0, 9);
    }
    catch {
      return [];
    }
  }

  isSelected(id: string): boolean { return this.selectedSongs().some(song => song.id === id); }

  addSong(song: Item) {
    if (this.isSelected(song.id))
      return;
    if (this.selectedSongs().length >= 9) {
      this.listMessage.set('Your list is full. Remove a song to add another.');
      return;
    }
    this.selectedSongs.update(songs => [...songs, song]);
    this.saveSongs(`${song.name} added to your list.`);
  }

  removeSong(id: string) {
    this.selectedSongs.update(songs => songs.filter(song => song.id !== id));
    this.saveSongs('Song removed. You can add another.');
  }

  private saveSongs(message: string) {
    try {
      localStorage.setItem('music-match:songs', JSON.stringify(this.selectedSongs()));
      this.listMessage.set(message);
    }
    catch {
      this.listMessage.set(`${message} Browser storage is unavailable; this list will not survive a refresh.`);
    }
  }

  private restoreProfile(): Profile {
    try {
      const saved = JSON.parse(localStorage.getItem('music-match:profile') || '{}');
      return {
        name: typeof saved?.name === 'string' ? saved.name.slice(0, 40) : '',
        bio: typeof saved?.bio === 'string' ? this.limitBio(saved.bio) : ''
      };
    } catch {
      return { name: '', bio: '' };
    }
  }

  saveProfile() {
    try {
      localStorage.setItem('music-match:profile', JSON.stringify(this.profile));
      this.profileStatus.set('Saved in this browser');
    } catch {
      this.profileStatus.set('Could not save. Browser storage is unavailable.');
    }
  }

  async search() {
    const query = this.query.trim();
    if (!query)
      return;
    this.request?.abort();
    const request = new AbortController();
    this.request = request;
    this.loading.set(true);
    this.error.set('');
    this.results.set(null);
    this.searchedQuery.set(query);
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: request.signal });
      const body = await response.text();
      let data;
      try {
        data = JSON.parse(body);
      }
      catch {
        throw new Error('The search API is unavailable. Start the API with npm run start:api and restart the Angular dev server to load its proxy configuration.');
      }
      if (!response.ok)
        throw new Error(data.error || 'Search is unavailable. Please try again.');
      if (!data || !Array.isArray(data.tracks) || !Array.isArray(data.albums)) {
        throw new Error('The search API returned an invalid response. Please try again.');
      }
      if (this.request === request)
        this.results.set(data);
    }
    catch (error) {
      if (!request.signal.aborted)
        this.error.set(error instanceof Error ? error.message : 'Could not connect. Please try again.');
    }
    finally {
      if (this.request === request)
        this.loading.set(false);
    }
  }
}
