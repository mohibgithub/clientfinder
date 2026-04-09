/**
 * ClientFinder — JSON File Database
 * Simple file-based storage. Drop-in replaceable with MongoDB.
 *
 * Collections stored as:  backend/data/<name>.json
 * Each collection is an array of objects with an 'id' field.
 */
'use strict';

const fs   = require('fs');
const path = require('path');
const DATA_DIR = path.join(__dirname, '..', 'data');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function _file(name) { return path.join(DATA_DIR, name + '.json'); }

function _read(name) {
  const fp = _file(name);
  if (!fs.existsSync(fp)) return [];
  try { return JSON.parse(fs.readFileSync(fp, 'utf8')); } catch { return []; }
}

function _write(name, data) {
  fs.writeFileSync(_file(name), JSON.stringify(data, null, 2), 'utf8');
}

const DB = {
  /** Find one record matching predicate */
  findOne(col, pred) {
    return _read(col).find(pred) || null;
  },

  /** Find all records matching predicate */
  findAll(col, pred) {
    const all = _read(col);
    return pred ? all.filter(pred) : all;
  },

  /** Insert a new record */
  insert(col, doc) {
    const all = _read(col);
    all.push(doc);
    _write(col, all);
    return doc;
  },

  /** Update matching records */
  update(col, pred, patch) {
    const all = _read(col);
    let changed = 0;
    const updated = all.map(r => {
      if (pred(r)) { changed++; return { ...r, ...patch }; }
      return r;
    });
    _write(col, updated);
    return changed;
  },

  /** Delete matching records */
  remove(col, pred) {
    const all = _read(col);
    const filtered = all.filter(r => !pred(r));
    _write(col, filtered);
    return all.length - filtered.length;
  },

  /** Count matching records */
  count(col, pred) {
    return _read(col).filter(pred || (() => true)).length;
  },
};

module.exports = DB;
