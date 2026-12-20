import { allStocks } from '../../../lib/data.js';

export const getStaticPaths = () => allStocks().map((stock) => ({ params: { code: stock.code }, props: { stock } }));

export const GET = ({ props }) => new Response(JSON.stringify(props.stock), { headers: { 'Content-Type': 'application/json' } });
