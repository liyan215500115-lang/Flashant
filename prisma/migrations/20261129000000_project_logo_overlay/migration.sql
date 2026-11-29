-- Optional project-level logo overlay recipe.
-- Additive and nullable. Does not store composited pixels and does not rewrite image URLs.
ALTER TABLE "ImageProject" ADD COLUMN "logoOverlay" JSONB;
