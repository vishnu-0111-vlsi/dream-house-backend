import { LoginForm } from "./LoginForm";
import Buyer from './Buyer.jpg';

export function BuyerLogin() {
    return <LoginForm portal="buyer" image={Buyer} />;
}
