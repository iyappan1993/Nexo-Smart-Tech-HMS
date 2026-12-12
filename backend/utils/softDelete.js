// Adds isDeleted/deletedAt fields and transparently excludes soft-deleted
// documents from find/findOne/findById/countDocuments queries, unless the
// query explicitly opts in with .setOptions({ includeDeleted: true }) or
// already filters on isDeleted itself.
function applySoftDelete(schema) {
  schema.add({
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date }
  });

  schema.pre(['find', 'findOne', 'countDocuments'], function excludeDeleted(next) {
    const options = this.getOptions();
    const filter = this.getFilter();
    if (!options.includeDeleted && filter.isDeleted === undefined) {
      this.where({ isDeleted: { $ne: true } });
    }
    next();
  });
}

module.exports = { applySoftDelete };
