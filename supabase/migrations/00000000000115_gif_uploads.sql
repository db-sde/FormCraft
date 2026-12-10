-- P1 spec 2 (video or GIF on questions): animated GIFs up to 8 MB in
-- the builder's image bucket. The builder still keeps other pictures to
-- 5 MB itself; the bucket can only hold one limit, so it is the larger.
-- Types are unchanged (GIF was already allowed; the first-frame poster
-- is a PNG).
update storage.buckets
set file_size_limit = 8388608 -- 8 MB
where id = 'theme-assets';
