CREATE INDEX IF NOT EXISTS fidle_pages_signin_expiry ON fidle_records(json_extract(value,'$.expires'))
WHERE kind IN ('invite','session','pages-start','pages-finish');
