-- Isolated Postgres fixture with a single test Auth account. No HTTP requests.
begin;
do $$
declare
  uid uuid;
  a uuid:=gen_random_uuid();
  w uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid();
  k uuid:=gen_random_uuid();
  k2 uuid:=gen_random_uuid();
  addr text:='demo@example.test';
  cid uuid;
  camp uuid;
  res jsonb;
begin
  select id into strict uid from auth.users where email=addr;
  insert into email_automations(id,key,name,trigger_type,is_active) values(a,a::text,'Test','manual',true);
  insert into email_automation_steps(automation_id,position,delay_hours,subject,html_body)
    values(a,1,0,'Test','Test');
  insert into payment_catalog(id,provider,tier,title,currency,amount,product_kind,product_ref,after_pay_mode,automation_id)
    values(c,'free','free','Test','RUB',0,'free',c::text,'automation',a);
  insert into payment_widgets(id,title,catalog_id) values(w,'Test',c);
  begin
    update payment_catalog set product_kind='one_time',provider='yookassa',tier='book' where id=c;
    raise exception 'Zero-price paid row accepted';
  exception when check_violation then null;
  end;
  insert into email_contacts(email,email_normalized,user_id,marketing_status,mailing_phase,mail_skip_left)
    values(addr,addr,uid,'exhausted','retired',6) returning id into cid;
  for i in 1..6 loop
    insert into email_campaigns(status,subject) values('sent','Test') returning id into camp;
    insert into email_campaign_sends(campaign_id,contact_id,status,locale,created_at)
      values(camp,cid,'delivered','ru',now()-interval '1 day');
  end loop;
  res:=reserve_free_widget(k,w,c,addr,null);
  assert res->>'result'='reserved' and res->>'userId'=uid::text;
  assert reserve_free_widget(k,w,c,addr,null)->>'result'='pending';
  assert reserve_free_widget(k2,w,c,addr,null)->>'result'='duplicate';
  res:=apply_free_widget(k,addr,'ru','test-token');
  assert res->>'mode'='automation';
  perform prepare_general_mailing_round(gen_random_uuid());
  assert exists(select 1 from jsonb_array_elements(email_segment_resolve('{"all_contacts":true}')->'contacts') x
    where x->>'email'=addr), 'Six old letters must not exclude this contact again';
  assert reserve_free_widget(k2,w,c,addr,null)->>'result'='done';
  update free_widget_requests set created_at=now()-interval '30 seconds' where id=k;
  assert reserve_free_widget(k,w,c,addr,null)->>'result'='done';
  update email_contacts set marketing_status='unsubscribed',mailing_phase='resting',mail_probe_fails=2 where id=cid;
  assert reserve_free_widget(k2,w,c,addr,null)->>'result'='reserved';
  perform apply_free_widget(k2,addr,'ru','another-token');
  assert exists(select 1 from email_contacts where id=cid and marketing_status='active'
    and mailing_phase='active' and mail_probe_fails=0 and mail_skip_left=0 and unsubscribe_token='test-token');
  assert (select count(*) from email_automation_enrollments where contact_id=cid and status='active'
    and current_position=0 and cycle_key='free:'||k2)=1;
  assert exists(select 1 from email_automation_enrollments where cycle_key='free:'||k and status='cancelled');
  perform public.cleanup_unconfirmed_auth_users(interval '1 hour');
  assert exists(select 1 from auth.users where id=uid);
  update free_widget_requests set created_at=now()-interval '30 seconds' where id=k2;
  update email_contacts set marketing_status='complained' where id=cid;
  assert reserve_free_widget(gen_random_uuid(),w,c,addr,null)->>'result'='unavailable';
end;
$$;
rollback;
