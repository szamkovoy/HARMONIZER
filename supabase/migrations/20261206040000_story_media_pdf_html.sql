-- Course lesson downloads may be a PDF or an HTML page, same public story-media bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'story-media',
  'story-media',
  true,
  209715200,
  array[
    'image/jpeg','image/png','image/webp','image/gif',
    'video/mp4','video/quicktime','video/webm',
    'audio/mpeg','audio/mp4','audio/m4a',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword','application/rtf','text/rtf',
    'application/pdf','text/html'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
