const REGISTERED_BY_POPULATE = { path: 'registeredById', select: 'name' };

// Reflects the current name of the user who registered the record, so a later
// name change shows up everywhere the record is displayed, instead of the
// name snapshot stored at creation time.
function withLiveRegisteredBy(doc) {
  // Use toJSON (not toObject) so the project's global id/virtuals transform
  // (config/db.js) still applies - toObject() would silently drop `id`.
  const obj = doc.toJSON ? doc.toJSON() : doc;
  const liveName = obj.registeredById && obj.registeredById.name;
  obj.registeredBy = liveName || obj.registeredBy || '';
  delete obj.registeredById;
  return obj;
}

module.exports = { REGISTERED_BY_POPULATE, withLiveRegisteredBy };
