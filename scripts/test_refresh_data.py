import unittest
from refresh_data import choose_gtfs, choose_ridership, archive_files, month_summary

def package(name,title,published,start,end,license='dl-de-by-2.0'):
    return {'name':name,'title':title,'author':'Hamburger Verkehrsverbund GmbH','license_id':license,'metadata_modified':published,'extras':[{'key':k,'value':v} for k,v in {'latestVersion':'true','publishing_date':published,'temporal_coverage_from':start,'temporal_coverage_to':end}.items()]}

class RefreshTests(unittest.TestCase):
    def test_select_latest_valid_open_feed(self):
        old=package('hvv-fahrplandaten-gtfs-old','GTFS','2026-11-25','2026-11-20','2027-12-11')
        current=package('hvv-fahrplandaten-gtfs-new','GTFS','2026-12-22','2026-12-22','2027-12-11')
        future=package('hvv-fahrplandaten-gtfs-future','GTFS','2026-12-26','2027-01-01','2027-12-11')
        restricted=package('hvv-fahrplandaten-gtfs-private','GTFS','2026-12-27','2026-12-27','2027-12-11',license='other')
        self.assertEqual(choose_gtfs([old,current,future,restricted],'2026-12-27'),current)
        with self.assertRaises(ValueError): choose_gtfs([restricted,future],'2026-12-27')
    def test_latest_annual_release(self):
        p=package('hvv-fahrgastzahlen-2025','hvv Fahrgastzahlen 2025','2026-06-02','','')
        q=package('hvv-fahrgastzahlen-2026','hvv Fahrgastzahlen 2026','2027-06-02','','')
        self.assertEqual(choose_ridership([q,p],'2026-12-27'),(2025,p))
    def test_archive_ignores_incomplete_month_and_unknown_hash(self):
        valid={'path':'monthly_processed_data/data-2026-11.parquet','lfs':{'oid':'a'*64}}
        future={'path':'monthly_processed_data/data-2026-12.parquet','lfs':{'oid':'b'*64}}
        invalid={'path':'monthly_processed_data/data-2026-10.parquet','lfs':{'oid':'unknown'}}
        self.assertEqual(archive_files([valid,future,invalid],'2026-12-27'),{'2026-11':valid})
    def test_month_summary_preserves_additive_counts(self):
        archive={'metadata':{'month':'2026-11','sha256':'a'*64,'archiveUrl':'https://example.test','selectedDepartures':8,'stations':['station 1']},'groups':[['2026-11-01',8,'S1',5,1,4,3,7.5],['2026-11-02',8,'S1',3,0,3,2,2.5]]}
        self.assertEqual(month_summary(archive)['lines']['S1'],[8,1,7,5,10])
        archive['metadata']['selectedDepartures']=7
        with self.assertRaises(ValueError):month_summary(archive)

if __name__=='__main__':unittest.main()
