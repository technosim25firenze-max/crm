-- Nuova fase "Da riattivare", in coda dopo "Non interessato", nelle bacheche Eventi e Individui.
-- È una fase aperta: i lead qui tornano tra quelli da seguire.
insert into pipeline_stages (pipeline_id, name, position)
select p.id, 'Da riattivare', coalesce((select max(position) from pipeline_stages s where s.pipeline_id = p.id), 0) + 1
from pipelines p
where p.kind in ('sales', 'individuals')
  and not exists (select 1 from pipeline_stages s where s.pipeline_id = p.id and s.name = 'Da riattivare');
