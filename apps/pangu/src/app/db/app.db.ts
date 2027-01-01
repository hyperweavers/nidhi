import Dexie, { EntityTable } from 'dexie';

import { Constants } from '../constants';
import { Holding } from '../models/portfolio';
import { Screener } from '../models/screener';
import { WatchList, WatchListStock } from '../models/watch-list';
import { applyDexieVersions } from './dexie.version';

class AppDB extends Dexie {
  stocks!: EntityTable<Holding, 'id'>;
  watchLists!: EntityTable<WatchList, 'id'>;
  watchListStocks!: EntityTable<WatchListStock, 'id'>;
  screeners!: EntityTable<Screener, 'id'>;

  constructor() {
    super(Constants.db.NAME);

    applyDexieVersions(this);
  }
}

export const db = new AppDB();
