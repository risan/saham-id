import { allIndices } from '../../../lib/data.js';

export const getStaticPaths = () => allIndices().map((index) => ({ params: { id: index.id }, props: { index } }));

export const GET = ({ props }) => new Response(JSON.stringify(props.index), { headers: { 'Content-Type': 'application/json' } });
