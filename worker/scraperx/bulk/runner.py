import argparse
import os
from pathlib import Path

from . import garden, house, jolipa, living, libra, dutch, richmond
from .core import Run, AccuracyError
from app_paths import validate_output_path

ADAPTERS={'richmond_interiors':richmond,'dutch_imports':dutch,'garden_trading':garden,'house_nordic':house,'jolipa':jolipa,'living_furn':living,'libra_interiors':libra}


def run_brand(brand, output=None, sample=0):
    adapter=ADAPTERS[brand]
    output=output or os.environ.get('SCRAPER_OUTPUT_FILE') or str(Path.cwd()/f'{brand}.xlsx')
    try:
        output=validate_output_path(output,brand)
    except ValueError as exc:
        print(str(exc),flush=True)
        return 2
    run=Run(brand,adapter.HEADERS,output,sample)
    mode='Richmond API retrieval' if brand=='richmond_interiors' else 'public API batch retrieval (purchasable products only)' if brand=='libra_interiors' else 'authenticated batch retrieval'
    freshness=('resume saved progress; original retrieval timestamps retained' if run.resume else 'fresh website retrieval; saved prices and availability are never reused')
    print(f'{brand}: {mode}; {freshness}.',flush=True)
    try:
        if run.failure:raise AccuracyError(run.failure)
        adapter.scrape(run)
    except KeyboardInterrupt:
        run.failure='Stopped by user. The previous successful Excel was preserved.'
    except AccuracyError as exc:
        run.failure=str(exc)
        if run.client.last_cache_key and brand != 'garden_trading':
            run.client.cache.pop(run.client.last_cache_key,None)
    except Exception as exc:
        # Never echo HTTP request objects or credentials from a transport error.
        run.failure=f'{type(exc).__name__}: unexpected supplier response; export needs review.'
    finally:
        run.client.session.close()
        try:
            run.checkpoint(force=True)
        except Exception as exc:
            run.failure = str(exc) if isinstance(exc, AccuracyError) else 'Cannot save recovery progress; check storage and account access.'
    return run.finish()


def main():
    p=argparse.ArgumentParser()
    p.add_argument('brand',choices=ADAPTERS)
    p.add_argument('--sample',type=int,default=0)
    p.add_argument('--output')
    args=p.parse_args()
    if args.sample<0: p.error('--sample must be non-negative')
    raise SystemExit(run_brand(args.brand,args.output,args.sample))


if __name__=='__main__':
    main()
